import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  IolAccount,
  IolActivity,
  IolActivityFilters,
  IolActivityList,
  IolBalances,
  IolCurrencyBalance,
  IolPosition,
} from '@iol-roundup/shared';
import { ApiException } from '../common/api-exception.js';
import {
  IolAccountClient,
  toCents,
  toIso,
  type RawActivity,
  type RawBalances,
  type RawCurrencyBalance,
  type RawOperation,
  type RawPosition,
  type RawPositions,
} from './iol-account-client.js';

export const IOL_ACCOUNT_CLIENT = Symbol('IOL_ACCOUNT_CLIENT');

const ACCOUNT_TTL_MS = 15_000;
const ACTIVITY_TTL_MS = 30_000;
const DEFAULT_DAYS = 30;
/** The IOL range is inclusive; a bigger span is almost never wanted. */
const MAX_DAYS = 366;

const txt = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? `${value}` : '';

const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const int = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) ? value : 0;

function currencyOf(value: unknown): 'ARS' | 'USD' {
  const upper = txt(value).toUpperCase();
  return upper.includes('USD') || upper.includes('US$') || upper.includes('U$S')
    ? 'USD'
    : 'ARS';
}

const DAY_MS = 86_400_000;

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Reads the real IOL account. Nothing here is a fixture. */
@Injectable()
export class IolAccountService {
  private readonly logger = new Logger(IolAccountService.name);
  private accountCache?: { at: number; value: IolAccount };
  private readonly activitiesCache = new Map<
    string,
    { at: number; value: IolActivityList }
  >();

  constructor(
    @Inject(IOL_ACCOUNT_CLIENT)
    private readonly client: IolAccountClient | null,
  ) {}

  async account(): Promise<IolAccount> {
    const client = this.requireClient();
    const cached = this.accountCache;
    if (cached && cached.at + ACCOUNT_TTL_MS > Date.now()) return cached.value;
    try {
      const [balances, positions] = await Promise.all([
        client.balances(),
        client.positions('ARS'),
      ]);
      const value = mapAccount(balances, positions, Date.now());
      this.accountCache = { at: Date.now(), value };
      return value;
    } catch (error) {
      this.unavailable(error);
    }
  }

  async activities(filters: IolActivityFilters): Promise<IolActivityList> {
    const client = this.requireClient();
    const key = JSON.stringify(filters);
    const cached = this.activitiesCache.get(key);
    if (cached && cached.at + ACTIVITY_TTL_MS > Date.now()) return cached.value;
    const { startDate, endDate } = rangeOf(filters, Date.now());
    try {
      const [activities, operations] = await Promise.all([
        client.activities({
          startDate,
          endDate,
          movementType: filters.movementType,
          state: filters.state,
          currency: filters.currency,
        }),
        // Naming the symbol is a nicety: a failure here keeps the deposit view.
        client
          .operations({
            startDate,
            endDate,
            state: filters.state,
            currency: filters.currency,
          })
          .catch(() => [] as RawOperation[]),
      ]);
      const byTicket = new Map(
        operations
          .map((operation) => [txt(operation.ticket_id), operation] as const)
          .filter(([ticket]) => ticket && ticket !== '0'),
      );
      const items = activities
        .map((activity) => mapActivity(activity, byTicket, Date.now()))
        .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate));
      const value = { items, total: items.length };
      this.activitiesCache.set(key, { at: Date.now(), value });
      return value;
    } catch (error) {
      this.unavailable(error);
    }
  }

  private requireClient(): IolAccountClient {
    if (!this.client) {
      throw new ApiException(
        503,
        'IOL_NOT_CONFIGURED',
        'IOL account is not configured',
      );
    }
    return this.client;
  }

  private unavailable(error: unknown): never {
    this.logger.warn(
      `IOL account read failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    throw new ApiException(502, 'IOL_UNAVAILABLE', 'IOL account is unavailable');
  }
}

function termBalances(raw: RawCurrencyBalance['totals']): {
  t0: bigint;
  t1: bigint;
  t2: bigint;
  t3: bigint;
} {
  return {
    t0: toCents(raw?.t0) ?? 0n,
    t1: toCents(raw?.t1) ?? 0n,
    t2: toCents(raw?.t2) ?? 0n,
    t3: toCents(raw?.t3) ?? 0n,
  };
}

function mapCurrency(
  raw: RawCurrencyBalance | null | undefined,
  currency: 'ARS' | 'USD',
): IolCurrencyBalance {
  return {
    currency,
    totalsCents: termBalances(raw?.totals),
    availableCents: termBalances(raw?.available),
    committedCents: termBalances(raw?.committed),
    availableForWithdrawalCents: toCents(raw?.available_for_withdrawal) ?? 0n,
  };
}

function mapBalances(raw: RawBalances): IolBalances {
  return {
    ars: mapCurrency(raw.ars, 'ARS'),
    usd: mapCurrency(raw.usd, 'USD'),
  };
}

/** `cents × quantity` with a fractional quantity, rounded to the nearest cent. */
function valueOf(cents: bigint, quantity: number): bigint {
  if (!Number.isFinite(quantity) || quantity <= 0) return 0n;
  const [whole, fraction = ''] = quantity.toFixed(6).split('.');
  const scaled = BigInt(`${whole}${fraction}`);
  return (cents * scaled + 500_000n) / 1_000_000n;
}

function mapPosition(raw: RawPosition): IolPosition {
  const quantity = num(raw.quantity);
  const currentPriceCents = toCents(raw.market_value?.current_price) ?? 0n;
  return {
    symbol: txt(raw.instrument?.symbol),
    name: txt(raw.instrument?.name),
    instrumentType: txt(raw.instrument?.type),
    currency: currencyOf(raw.instrument?.currency),
    quantity,
    averageEntryPriceCents: toCents(raw.cost_basis?.average_entry_price) ?? 0n,
    totalCostCents: toCents(raw.cost_basis?.total_cost) ?? 0n,
    currentPriceCents,
    marketValueCents: valueOf(currentPriceCents, quantity),
    unrealizedPlCents: toCents(raw.profit_loss?.unrealized_pl, true) ?? 0n,
    unrealizedPlPercent: num(raw.profit_loss?.unrealized_pl_percent),
    portfolioWeightPercent: num(raw.portfolio_weight_percent),
  };
}

function mapAccount(
  balances: RawBalances,
  positions: RawPositions,
  now: number,
): IolAccount {
  // A position without a ticker cannot be shown against a route.
  const items = (positions.positions ?? [])
    .map(mapPosition)
    .filter((position) => position.symbol.length > 0);
  return {
    asOf: new Date(now).toISOString(),
    balances: mapBalances(balances),
    positions: items,
    positionsCount: items.length,
    totalMarketValueCents: toCents(positions.total_market_value) ?? 0n,
  };
}

function mapActivity(
  raw: RawActivity,
  byTicket: Map<string, RawOperation>,
  now: number,
): IolActivity {
  const ticketId = txt(raw.ticket_id);
  const operation = ticketId && ticketId !== '0' ? byTicket.get(ticketId) : undefined;
  const fees = raw.fees ?? {};
  return {
    id: txt(raw.id),
    ticketId,
    type: txt(raw.activity_type),
    typeId: int(raw.activity_type_id),
    accountType: txt(raw.account_type),
    tradeDate: toIso(raw.trade_date, now),
    settlementDate: toIso(raw.settlement_date, now),
    quantity: num(raw.qty),
    priceCents: toCents(raw.price) ?? 0n,
    currency: currencyOf(raw.currency),
    netAmountCents: toCents(raw.net_amount, true) ?? 0n,
    feesCents:
      (toCents(fees.commission) ?? 0n) +
      (toCents(fees.vat) ?? 0n) +
      (toCents(fees.other) ?? 0n),
    status: txt(raw.status),
    symbol: operation && txt(operation.symbol) ? txt(operation.symbol) : null,
    description:
      operation && txt(operation.description) ? txt(operation.description) : null,
  };
}

function rangeOf(filters: IolActivityFilters, now: number) {
  const to = filters.to ?? utcDay(now);
  const from =
    filters.from ?? utcDay(Date.parse(`${to}T00:00:00Z`) - DEFAULT_DAYS * DAY_MS);
  if (from > to) {
    throw new ApiException(
      400,
      'INVALID_DATE_RANGE',
      '`from` must not be after `to`',
    );
  }
  if (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > MAX_DAYS * DAY_MS) {
    throw new ApiException(
      400,
      'DATE_RANGE_TOO_LARGE',
      `The range cannot exceed ${MAX_DAYS} days`,
    );
  }
  return { startDate: from, endDate: to };
}
