/*
 * The round-up broker for the IOL demo account: it places real buy orders on
 * the newer API (`api.iolinversiones.com`), the same account as Operar. It is
 * only used with EXECUTION_MODE=iol-sim and IOL_SEND_ORDERS=true.
 */
import { randomUUID } from 'node:crypto';
import type {
  IolAccountClient,
  RawOperation,
  RawReply,
} from '../iol-account/iol-account-client.js';
import { toCents } from '../iol-account/iol-account-client.js';
import { type InstrumentType } from '@iol-roundup/shared';
import type { InstrumentQuote } from '../market/quote-provider.js';
import type {
  Broker,
  ExecutionReport,
  OrderRequest,
  Placement,
  WorkingOrder,
} from './broker.js';
import { estimatedFee } from './pricing.js';

/** Statuses that mean IOL refused the request without placing anything. */
const REFUSED = new Set([400, 401, 403, 404, 422, 429]);
const WORKING = new Set(['pending', 'in_progress']);
const DONE = new Set(['completed', 'executed', 'finished']);
const CANCELLED = new Set(['cancelled']);
const REJECTED = new Set(['rejected']);

const txt = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? `${value}` : '';

const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const argentinaToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(Date.now());

const dayMinus = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** Cents become a JSON number only where IOL asks for one. */
const price = (cents: bigint) => Number(cents) / 100;

function marketId(market: string): 'BCBA' | 'NYSE' | 'NASDAQ' {
  const upper = market.toUpperCase();
  return upper === 'NYSE' || upper === 'NASDAQ' ? upper : 'BCBA';
}

function orderIdOf(reply: RawReply): string {
  const body = reply.body as {
    data?: { order_id?: unknown; successful_purchase?: unknown } | null;
  } | null;
  return txt(body?.data?.order_id);
}

function accepted(reply: RawReply): boolean {
  const body = reply.body as {
    data?: { successful_purchase?: unknown } | null;
  } | null;
  return (
    reply.status >= 200 &&
    reply.status < 300 &&
    body?.data?.successful_purchase === true &&
    orderIdOf(reply) !== ''
  );
}

interface PlacementRaw {
  mode: 'iol-v2';
  orderId?: string;
  instrumentType?: InstrumentType;
  request?: unknown;
  httpStatus?: number;
  response?: unknown;
  reason?: string;
  error?: string;
}

export interface IolDemoOptions {
  readonly maxOrderCents: bigint;
}

export class IolDemoBroker implements Broker {
  readonly pollSeconds = 30;
  readonly external = true;

  constructor(
    private readonly client: IolAccountClient,
    private readonly options: IolDemoOptions,
  ) {}

  async place(
    order: OrderRequest,
    quote: InstrumentQuote,
  ): Promise<Placement> {
    const notSent = (
      outcome: 'failed' | 'rejected',
      reason: string,
    ): Placement => ({
      outcome,
      raw: { mode: 'iol-v2', reason } satisfies PlacementRaw,
    });
    if (quote.instrumentType === 'FCI') {
      return notSent('failed', 'fund subscriptions are not supported');
    }
    const notional = BigInt(order.quantity) * order.limitPriceCents;
    if (notional > this.options.maxOrderCents) {
      return notSent(
        'failed',
        `${notional} cents is above IOL_MAX_ORDER_CENTS (${this.options.maxOrderCents})`,
      );
    }
    const request = {
      symbol: order.symbol,
      market_id: marketId(order.market),
      side: 'buy',
      order_type: 'limit',
      quantity: order.quantity,
      limit_price: price(order.limitPriceCents),
      due_date: argentinaToday(),
      settlement_term: 'T1',
    };
    const raw: PlacementRaw = {
      mode: 'iol-v2',
      instrumentType: quote.instrumentType,
      request,
    };
    let reply: RawReply;
    try {
      reply = await this.client.placeOrder(request, order.id ?? randomUUID());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('IOL login failed')) {
        return notSent('rejected', 'IOL login failed');
      }
      return {
        outcome: 'unknown',
        raw: {
          ...raw,
          error: error instanceof Error ? error.name : 'Error',
        },
      };
    }
    const orderId = orderIdOf(reply);
    const answered = {
      ...raw,
      orderId: orderId || undefined,
      httpStatus: reply.status,
      response: reply.body,
    } satisfies PlacementRaw;
    if (REFUSED.has(reply.status)) {
      return { outcome: 'failed', raw: answered };
    }
    if (accepted(reply)) {
      const numeric = /^\d{1,18}$/.test(orderId) ? BigInt(orderId) : undefined;
      return { outcome: 'accepted', orderNumber: numeric, raw: answered };
    }
    if (reply.status >= 200 && reply.status < 300) {
      return { outcome: 'failed', raw: answered };
    }
    return { outcome: 'unknown', raw: answered };
  }

  async status(order: WorkingOrder): Promise<ExecutionReport> {
    const placement = (order.rawResponse as { placement?: PlacementRaw } | null)
      ?.placement;
    const orderId =
      placement?.orderId ??
      (order.iolOrderNumber !== null ? order.iolOrderNumber.toString() : '');
    if (!orderId) throw new Error('the order has no IOL order id');
    const operations = await this.client.operations({
      startDate: dayMinus(7),
      endDate: argentinaToday(),
      state: 'all',
      currency: 'all',
      country: 'all',
    });
    const found = operations.find(
      (operation: RawOperation) => txt(operation.order_id) === orderId,
    );
    if (!found) {
      return {
        status: 'WORKING',
        filledQuantity: 0,
        avgPriceCents: null,
        feesCents: 0n,
        raw: { mode: 'iol-v2', pending: orderId },
      };
    }
    const state = txt(found.status).toLowerCase();
    const quantity = num(found.executed?.qty);
    const avgPriceCents = toCents(found.executed?.price);
    const amount =
      toCents(found.executed?.amount) ??
      (avgPriceCents !== null ? avgPriceCents * BigInt(quantity) : 0n);
    const instrumentType = placement?.instrumentType ?? 'ACCION';
    const feesCents = quantity > 0 ? estimatedFee(amount, instrumentType) : 0n;

    let status: ExecutionReport['status'];
    if (DONE.has(state)) {
      status = quantity > 0 ? 'FILLED' : 'CANCELLED';
    } else if (CANCELLED.has(state)) {
      status = quantity > 0 ? 'PARTIAL' : 'CANCELLED';
    } else if (REJECTED.has(state)) {
      status = 'REJECTED';
    } else if (WORKING.has(state)) {
      status = quantity > 0 ? 'PARTIAL' : 'WORKING';
    } else {
      throw new Error(`operation ${orderId} is in state ${state}`);
    }
    return {
      status,
      filledQuantity: quantity,
      avgPriceCents: quantity > 0 ? avgPriceCents : null,
      feesCents,
      raw: { mode: 'iol-v2', operation: found },
    };
  }
}
