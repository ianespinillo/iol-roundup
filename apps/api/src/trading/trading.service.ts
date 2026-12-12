import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  TRADING_MARKETS,
  type TradingAsset,
  type TradingAssetDetail,
  type TradingAssetList,
  type TradingAssetType,
  type TradingAssetsQuery,
  type TradingConfig,
  type TradingEstimate,
  type TradingOrderInput,
  type TradingOrderStatus,
  type TradingPanel,
  type TradingQuote,
} from '@iol-roundup/shared';
import { ApiException } from '../common/api-exception.js';
import { ManualTradingService } from '../execution/manual-trading.service.js';
import {
  type IolAccountClient,
  toCents,
  toIso,
  type RawAsset,
  type RawAssetType,
  type RawEstimate,
  type RawPanel,
  type RawQuote,
  type RawScreenerItem,
} from '../iol-account/iol-account-client.js';
import { IOL_ACCOUNT_CLIENT } from '../iol-account/iol-account.service.js';

const TYPES_TTL_MS = 3_600_000;
const PANELS_TTL_MS = 3_600_000;
const ASSETS_TTL_MS = 15_000;
const ASSET_TTL_MS = 300_000;
const QUOTE_TTL_MS = 15_000;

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

function marketOf(value: unknown, fallback: 'BCBA' | 'NYSE' | 'NASDAQ' = 'BCBA') {
  const market = txt(value).toUpperCase();
  return (TRADING_MARKETS as readonly string[]).includes(market)
    ? (market as 'BCBA' | 'NYSE' | 'NASDAQ')
    : fallback;
}

function termOf(value: unknown): 'T0' | 'T1' | 'T2' {
  const term = txt(value).toUpperCase();
  return term === 'T0' || term === 'T2' ? term : 'T1';
}

const argentinaToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(Date.now());

/** Market data and estimates for the Operar screen. */
@Injectable()
export class TradingService {
  private readonly logger = new Logger(TradingService.name);
  private readonly typesCache = new Map<
    string,
    { at: number; value: TradingAssetType[] }
  >();
  private readonly panelsCache = new Map<
    string,
    { at: number; value: TradingPanel[] }
  >();
  private readonly assetsCache = new Map<
    string,
    { at: number; value: TradingAssetList }
  >();
  private readonly assetCache = new Map<
    string,
    { at: number; value: TradingAssetDetail }
  >();
  private readonly quoteCache = new Map<
    string,
    { at: number; value: TradingQuote }
  >();

  constructor(
    @Inject(IOL_ACCOUNT_CLIENT)
    private readonly client: IolAccountClient | null,
    private readonly manual: ManualTradingService,
  ) {}

  config(): TradingConfig {
    return this.manual.config();
  }

  async types(country: 'AR' | 'US'): Promise<{ items: TradingAssetType[] }> {
    const cached = this.typesCache.get(country);
    if (cached && cached.at + TYPES_TTL_MS > Date.now()) {
      return { items: cached.value };
    }
    try {
      const items = (await this.requireClient().assetTypes(country)).map(
        (type: RawAssetType) => ({ id: txt(type.id), name: txt(type.name) }),
      );
      this.typesCache.set(country, { at: Date.now(), value: items });
      return { items };
    } catch (error) {
      this.unavailable(error);
    }
  }

  async panels(
    country: 'AR' | 'US',
    type: string,
  ): Promise<{ items: TradingPanel[] }> {
    const key = `${country}:${type}`;
    const cached = this.panelsCache.get(key);
    if (cached && cached.at + PANELS_TTL_MS > Date.now()) {
      return { items: cached.value };
    }
    try {
      const items = (await this.requireClient().panels(country, type)).map(
        (panel: RawPanel) => ({ id: txt(panel.id), name: txt(panel.name) }),
      );
      this.panelsCache.set(key, { at: Date.now(), value: items });
      return { items };
    } catch (error) {
      this.unavailable(error);
    }
  }

  async assets(query: TradingAssetsQuery): Promise<TradingAssetList> {
    const key = JSON.stringify(query);
    const cached = this.assetsCache.get(key);
    if (cached && cached.at + ASSETS_TTL_MS > Date.now()) return cached.value;
    try {
      const rows = await this.requireClient().screener(
        query.country,
        query.type,
        query.panel,
        query.term,
      );
      const items = rows
        .map(mapAsset)
        .filter((asset) => asset.symbol.length > 0)
        .sort((a, b) => b.volume - a.volume || a.symbol.localeCompare(b.symbol));
      const value = { items, total: items.length };
      this.assetsCache.set(key, { at: Date.now(), value });
      return value;
    } catch (error) {
      this.unavailable(error);
    }
  }

  async asset(symbol: string, market: string): Promise<TradingAssetDetail> {
    const key = `${market}:${symbol}`;
    const cached = this.assetCache.get(key);
    if (cached && cached.at + ASSET_TTL_MS > Date.now()) return cached.value;
    try {
      const raw = await this.requireClient().asset(symbol, market);
      const value = mapDetail(raw);
      this.assetCache.set(key, { at: Date.now(), value });
      return value;
    } catch (error) {
      this.unavailable(error);
    }
  }

  async quote(
    symbol: string,
    market: string,
    term: 'T0' | 'T1',
  ): Promise<TradingQuote> {
    const key = `${market}:${symbol}:${term}`;
    const cached = this.quoteCache.get(key);
    if (cached && cached.at + QUOTE_TTL_MS > Date.now()) return cached.value;
    try {
      const raw = await this.requireClient().quote(symbol, market, term);
      const value = mapQuote(raw, symbol, market);
      this.quoteCache.set(key, { at: Date.now(), value });
      return value;
    } catch (error) {
      this.unavailable(error);
    }
  }

  async estimate(input: TradingOrderInput): Promise<TradingEstimate> {
    try {
      const raw = await this.requireClient().estimate({
        symbol: input.symbol,
        market_id: input.market,
        side: input.side,
        order_type: input.orderType,
        ...(input.quantity === undefined ? {} : { quantity: input.quantity }),
        ...(input.notionalCents === undefined
          ? {}
          : { notional: Number(input.notionalCents) / 100 }),
        ...(input.orderType === 'limit' && input.limitPriceCents !== undefined
          ? { limit_price: Number(input.limitPriceCents) / 100 }
          : {}),
        due_date: input.dueDate ?? argentinaToday(),
        settlement_term: input.settlementTerm,
      });
      return mapEstimate(raw);
    } catch (error) {
      this.unavailable(error);
    }
  }

  place(input: TradingOrderInput, idempotencyKey: unknown) {
    return this.manual.place(input, idempotencyKey);
  }

  cancel(orderId: string) {
    return this.manual.cancel(orderId);
  }

  status(orderId: string, days: number): Promise<TradingOrderStatus> {
    return this.manual.status(orderId, days);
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
    if (error instanceof ApiException) throw error;
    const message = error instanceof Error ? error.message : String(error);
    if (/HTTP 404/.test(message)) {
      throw new ApiException(
        404,
        'IOL_NOT_FOUND',
        'IOL has no such asset or panel',
      );
    }
    this.logger.warn(`IOL trading read failed: ${message}`);
    throw new ApiException(502, 'IOL_UNAVAILABLE', 'IOL is unavailable');
  }
}

function mapAsset(raw: RawScreenerItem): TradingAsset {
  return {
    symbol: txt(raw.instrument?.symbol),
    name: txt(raw.instrument?.name),
    market: marketOf(raw.instrument?.market),
    currency: currencyOf(raw.instrument?.currency),
    lastCents: toCents(raw.quotes?.last) ?? 0n,
    bidCents: toCents(raw.book?.bid?.price),
    askCents: toCents(raw.book?.ask?.price),
    changePercent: num(raw.quotes?.change_percent),
    volume: num(raw.quotes?.volume),
  };
}

function mapDetail(raw: RawAsset): TradingAssetDetail {
  return {
    symbol: txt(raw.symbol),
    name: txt(raw.name),
    market: marketOf(raw.market),
    currency: currencyOf(raw.currency),
    assetType: txt(raw.asset_type),
    country: txt(raw.country),
    defaultSettlementTerm: termOf(raw.default_settlement_term),
    lotSize: Math.max(1, int(raw.trading_info?.lot_size)),
    minimumQuantity: num(raw.trading_info?.minimum_quantity),
    minimumInvestmentCents:
      toCents(raw.trading_info?.minimum_investment) ?? 0n,
  };
}

function mapQuote(
  raw: RawQuote,
  symbol: string,
  market: string,
): TradingQuote {
  return {
    symbol: txt(raw.symbol) || symbol,
    market: marketOf(raw.market, marketOf(market)),
    currency: currencyOf(raw.currency),
    lastCents: toCents(raw.prices?.current) ?? 0n,
    // The quote endpoint does not publish the book.
    bidCents: null,
    askCents: null,
    lotSize: Math.max(1, int(raw.lot_size)),
    asOf: toIso(raw.last_updated, Date.now()),
    maturityDate:
      typeof raw.maturity_date === 'string' ? raw.maturity_date : null,
  };
}

function mapEstimate(raw: RawEstimate): TradingEstimate {
  return {
    amountCents: toCents(raw.amount?.value) ?? 0n,
    currency: currencyOf(raw.amount?.currency),
    commissionCents: toCents(raw.commission?.value) ?? 0n,
    vatCents: toCents(raw.regulatory_fees?.vat?.value) ?? 0n,
    marketFeeCents: toCents(raw.regulatory_fees?.market_fee?.value) ?? 0n,
  };
}
