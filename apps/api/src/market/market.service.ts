import { Inject, Injectable, Optional } from '@nestjs/common';
import { ApiException } from '../common/api-exception.js';
import {
  type InstrumentQuote,
  QUOTE_PROVIDER,
  type QuoteProvider,
} from './quote-provider.js';

export const CLOCK = Symbol('CLOCK');

export interface SymbolReference {
  symbol: string;
  market: string;
  /** Field of the request that named it. */
  path: string;
}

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

  /** Rejects the request unless every instrument exists (planning 4.2, rule 5). */
  async requireKnown(references: SymbolReference[]): Promise<void> {
    const issues = [];
    for (const { symbol, market, path } of references) {
      const info = await this.provider.find(symbol, market);
      if (!info) {
        issues.push({ path, message: `unknown symbol ${symbol}` });
      } else if (info.instrumentType === 'ACCION') {
        // Argentine stocks without a CEDEAR are bought in dollars by IOL.
        issues.push({
          path,
          message: `${symbol} has no CEDEAR; only CEDEARs in pesos can be bought`,
        });
      }
    }
    if (issues.length > 0) {
      const withoutCedear = issues.some((issue) =>
        issue.message.includes('has no CEDEAR'),
      );
      throw new ApiException(
        400,
        withoutCedear ? 'ONLY_CEDEARS' : 'UNKNOWN_SYMBOL',
        withoutCedear
          ? 'Solo se pueden comprar CEDEARs en pesos'
          : 'Unknown symbol',
        issues,
      );
    }
  }

  list() {
    return this.provider.list();
  }

  search(query: string) {
    return this.provider.search(query);
  }
}
