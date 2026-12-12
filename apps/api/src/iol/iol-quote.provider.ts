import { findInCatalog, searchCatalog } from '../market/catalog.js';
import type {
  InstrumentQuote,
  QuoteProvider,
} from '../market/quote-provider.js';
import type { IolClient } from './iol-client.js';

const HEALTH_TTL_MS = 30_000;

/**
 * Real quotes from IOL. Search and instrument types still come from the local
 * catalog: those IOL endpoints have not been verified.
 */
export class IolQuoteProvider implements QuoteProvider {
  readonly cacheMs = 20_000;
  private checked?: { at: number; status: 'up' | 'down' };

  constructor(private readonly client: IolClient) {}

  async quote(symbol: string, market: string): Promise<InstrumentQuote | null> {
    const quote = await this.client.quote(market, symbol);
    if (!quote) return null;
    const { description: _description, ...prices } = quote;
    return {
      symbol,
      market,
      instrumentType:
        findInCatalog(symbol, market)?.instrumentType ?? 'CEDEAR',
      ...prices,
    };
  }

  async search(query: string) {
    return searchCatalog(query);
  }

  async health() {
    if (this.checked && Date.now() - this.checked.at < HEALTH_TTL_MS) {
      return this.checked.status;
    }
    const status = await this.client.token().then(
      () => 'up' as const,
      () => 'down' as const,
    );
    this.checked = { at: Date.now(), status };
    return status;
  }
}
