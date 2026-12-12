import { findInCatalog, searchCatalog } from './catalog.js';
import type { InstrumentQuote, QuoteProvider } from './quote-provider.js';

const AS_OF = '2026-01-02T15:00:00.000Z';

/** Deterministic quotes, used by tests and whenever IOL is not configured. */
export class FixtureQuoteProvider implements QuoteProvider {
  readonly cacheMs: number = 0;
  private readonly prices = new Map<string, bigint>();

  /** Moves a price, to exercise what happens when the market does. */
  setPrice(symbol: string, priceCents: bigint): void {
    this.prices.set(symbol, priceCents);
  }

  resetPrices(): void {
    this.prices.clear();
  }

  async quote(symbol: string, market: string): Promise<InstrumentQuote | null> {
    const item = findInCatalog(symbol, market);
    if (!item) return null;
    const price = this.prices.get(symbol) ?? item.priceCents;
    return {
      symbol,
      market,
      instrumentType: item.instrumentType,
      lastCents: price,
      bidCents: price,
      askCents: price,
      asOf: AS_OF,
    };
  }

  async search(query: string) {
    return searchCatalog(query);
  }

  async health() {
    return 'disabled' as const;
  }
}
