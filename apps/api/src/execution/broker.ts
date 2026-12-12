import type { InstrumentType, OrderStatus } from '@iol-roundup/shared';
import type { InstrumentQuote } from '../market/quote-provider.js';
import { estimatedFee } from './pricing.js';

export const BROKER = Symbol('BROKER');

export interface OrderRequest {
  symbol: string;
  market: string;
  quantity: number;
  limitPriceCents: bigint;
}

export interface Placement {
  accepted: boolean;
  raw: Record<string, unknown>;
}

export interface ExecutionReport {
  status: Extract<OrderStatus, 'PARTIAL' | 'FILLED' | 'CANCELLED' | 'REJECTED'>;
  filledQuantity: number;
  avgPriceCents: bigint | null;
  feesCents: bigint;
  raw: Record<string, unknown>;
}

export interface WorkingOrder extends OrderRequest {
  rawResponse: unknown;
}

/** Where orders go. The only implementation is paper (assumption A5). */
export interface Broker {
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
  async place(order: OrderRequest, quote: InstrumentQuote): Promise<Placement> {
    const price = quote.askCents ?? quote.lastCents;
    if (price > order.limitPriceCents) {
      return {
        accepted: false,
        raw: { mode: 'paper', reason: 'price above the limit' },
      };
    }
    const fill: PaperFill = {
      mode: 'paper',
      fillPriceCents: price.toString(),
      instrumentType: quote.instrumentType,
    };
    return { accepted: true, raw: { ...fill } };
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
