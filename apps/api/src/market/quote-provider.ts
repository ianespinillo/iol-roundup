import type { InstrumentType, Quote } from '@iol-roundup/shared';

export const QUOTE_PROVIDER = Symbol('QUOTE_PROVIDER');

export interface InstrumentInfo {
  symbol: string;
  market: string;
  description: string;
  instrumentType: InstrumentType;
}

export type InstrumentQuote = Quote & { instrumentType: InstrumentType };

/** Read-only market data. Nothing behind this interface can place an order. */
export interface QuoteProvider {
  /** How long a quote may be reused. */
  readonly cacheMs: number;
  /** `null` when the instrument does not exist. */
  quote(symbol: string, market: string): Promise<InstrumentQuote | null>;
  /** Every instrument that can be chosen. */
  list(): Promise<InstrumentInfo[]>;
  /** The listed instrument, traded or not; `null` when there is none. */
  find(symbol: string, market: string): Promise<InstrumentInfo | null>;
  search(query: string): Promise<InstrumentInfo[]>;
  health(): Promise<'up' | 'down' | 'disabled'>;
}
