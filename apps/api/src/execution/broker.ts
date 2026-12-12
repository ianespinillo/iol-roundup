import type { InstrumentType, OrderStatus } from '@iol-roundup/shared';
import type { InstrumentQuote } from '../market/quote-provider.js';
import { estimatedFee } from './pricing.js';

export const BROKER = Symbol('BROKER');

export interface OrderRequest {
  /** The order row id, used as the IOL idempotency key. */
  id?: string;
  symbol: string;
  market: string;
  quantity: number;
  limitPriceCents: bigint;
}

export type Placement = {
  raw: Record<string, unknown>;
} & (
  | { outcome: 'accepted'; orderNumber?: bigint }
  /** Nothing was placed; execution tries again with a new order. */
  | { outcome: 'rejected' }
  /** Nothing was placed; only an admin tries again. */
  | { outcome: 'failed' }
  /** It may have been placed: never sent again without an admin. */
  | { outcome: 'unknown' }
);

export interface ExecutionReport {
  /** `WORKING` has bought nothing yet; `PARTIAL` is still buying. */
  status:
    | 'WORKING'
    | Extract<OrderStatus, 'PARTIAL' | 'FILLED' | 'CANCELLED' | 'REJECTED'>;
  filledQuantity: number;
  avgPriceCents: bigint | null;
  feesCents: bigint;
  raw: Record<string, unknown>;
}

export interface WorkingOrder extends OrderRequest {
  iolOrderNumber: bigint | null;
  rawResponse: unknown;
}

/** Where orders go: paper, or IOL with real money. */
export interface Broker {
  /** Seconds between two questions about a working order. */
  readonly pollSeconds: number;
  /**
   * Whether `place` has effects outside this database. When it does, the order
   * is committed as sending before the call, a failed call is never repeated by
   * itself, and neither is an order that ended without buying.
   */
  readonly external: boolean;
  place(order: OrderRequest, quote: InstrumentQuote): Promise<Placement>;
  status(order: WorkingOrder): Promise<ExecutionReport>;
}

interface PaperFill {
  mode: 'paper';
  fillPriceCents: string;
  instrumentType: InstrumentType;
}

/** Fills a marketable limit order in full at the quoted ask. Calls nobody. */
export class PaperBroker implements Broker {
  readonly pollSeconds = 5;
  readonly external = false;

  async place(order: OrderRequest, quote: InstrumentQuote): Promise<Placement> {
    const price = quote.askCents ?? quote.lastCents;
    if (price > order.limitPriceCents) {
      return {
        outcome: 'rejected',
        raw: { mode: 'paper', reason: 'price above the limit' },
      };
    }
    const fill: PaperFill = {
      mode: 'paper',
      fillPriceCents: price.toString(),
      instrumentType: quote.instrumentType,
    };
    return { outcome: 'accepted', raw: { ...fill } };
  }

  async status(order: WorkingOrder): Promise<ExecutionReport> {
    const fill = (order.rawResponse as { placement: PaperFill }).placement;
    const price = BigInt(fill.fillPriceCents);
    return {
      status: 'FILLED',
      filledQuantity: order.quantity,
      avgPriceCents: price,
      feesCents: estimatedFee(
        BigInt(order.quantity) * price,
        fill.instrumentType,
      ),
      raw: { mode: 'paper' },
    };
  }
}
