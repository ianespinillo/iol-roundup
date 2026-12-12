import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  type InstrumentQuote,
  QUOTE_PROVIDER,
  type QuoteProvider,
} from './quote-provider.js';

export const CLOCK = Symbol('CLOCK');

/** Quotes with the short cache of planning 5.3. */
@Injectable()
export class MarketService {
  private readonly cache = new Map<
    string,
    { expiresAt: number; quote: InstrumentQuote }
  >();

  constructor(
    @Inject(QUOTE_PROVIDER) private readonly provider: QuoteProvider,
    @Optional() @Inject(CLOCK) private readonly now: () => number = Date.now,
  ) {}

  async quote(symbol: string, market: string): Promise<InstrumentQuote | null> {
    const key = `${market}:${symbol}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) return cached.quote;
    const quote = await this.provider.quote(symbol, market);
    if (quote && this.provider.cacheMs > 0) {
      this.cache.set(key, {
        quote,
        expiresAt: this.now() + this.provider.cacheMs,
      });
    }
    return quote;
  }

  search(query: string) {
    return this.provider.search(query);
  }
}
