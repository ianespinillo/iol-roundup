import { Logger } from '@nestjs/common';
import { DEFAULT_MARKET, filterInstruments, symbolSchema } from '@iol-roundup/shared';
import { findInCatalog } from '../market/catalog.js';
import type {
  InstrumentInfo,
  InstrumentQuote,
  QuoteProvider,
} from '../market/quote-provider.js';
import { type IolClient, IolError, type IolList, type IolListing } from './iol-client.js';

const HEALTH_TTL_MS = 30_000;
const LIST_TTL_MS = 300_000;
/** A list with a panel missing is asked for again soon. */
const PARTIAL_TTL_MS = 30_000;

const PANELS: [IolList, 'ACCION' | 'CEDEAR' | 'FCI'][] = [
  ['acciones', 'ACCION'],
  ['cedears', 'CEDEAR'],
  ['fci', 'FCI'],
];

type Listed = IolListing & InstrumentInfo;

interface Listing {
  bySymbol: Map<string, Listed>;
  /** A panel never answered, so an absent symbol may still exist. */
  partial: boolean;
  expiresAt: number;
}

/**
 * Real market data from IOL. The instruments are the peso titles of the
 * acciones, cedears and FCI lists, and their type is that of their list.
 */
export class IolQuoteProvider implements QuoteProvider {
  readonly cacheMs = 20_000;
  private readonly logger = new Logger(IolQuoteProvider.name);
  private readonly panels = new Map<IolList, Listed[]>();
  private listing?: Listing;
  private loading?: Promise<Listing>;
  private checked?: { at: number; status: 'up' | 'down' };

  constructor(
    private readonly client: IolClient,
    private readonly now: () => number = Date.now,
  ) {}

  async quote(symbol: string, market: string): Promise<InstrumentQuote | null> {
    const item = await this.listed(symbol, market);
    if (!item) return null;
    const { instrumentType } = item;
    // Funds have no title quote: their unit value comes with the list.
    if (instrumentType === 'FCI') {
      const { lastCents, bidCents, askCents, asOf } = item;
      if (lastCents === null) return null;
      return { symbol, market, instrumentType, lastCents, bidCents, askCents, asOf };
    }
    const quote = await this.client.quote(market, symbol);
    if (!quote) return null;
    const { description: _description, ...prices } = quote;
    return { symbol, market, instrumentType, ...prices };
  }

  async list(): Promise<InstrumentInfo[]> {
    const { bySymbol } = await this.load();
    return [...bySymbol.values()]
      // Argentine stocks without a CEDEAR trade in dollars; the app buys in pesos.
      .filter((item) => item.instrumentType !== 'ACCION')
      .map(({ symbol, market, description, instrumentType }) => ({
        symbol,
        market,
        description,
        instrumentType,
      }))
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
  }

  async find(symbol: string, market: string): Promise<InstrumentInfo | null> {
    const item = await this.listed(symbol, market);
    if (!item) return null;
    const { description, instrumentType } = item;
    return { symbol, market, description, instrumentType };
  }

  async search(query: string) {
    return filterInstruments(await this.list(), query);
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

  private async listed(symbol: string, market: string) {
    if (market !== DEFAULT_MARKET) return null;
    const { bySymbol, partial } = await this.load();
    const item = bySymbol.get(symbol);
    if (!item && partial) {
      throw new IolError(`IOL instrument list is incomplete; cannot check ${symbol}`);
    }
    return item ?? null;
  }

  private async load(): Promise<Listing> {
    if (this.listing && this.listing.expiresAt > this.now()) return this.listing;
    this.loading ??= this.fetchLists().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  /** A panel that fails keeps its last rows. */
  private async fetchLists(): Promise<Listing> {
    const results = await Promise.allSettled(
      PANELS.map(([name]) => this.client.list(name)),
    );
    let answered = 0;
    results.forEach((result, index) => {
      const [name, type] = PANELS[index]!;
      if (result.status === 'rejected') {
        this.logger.warn(`${name} list: ${String(result.reason)}`);
        return;
      }
      answered += 1;
      this.panels.set(
        name,
        result.value
          .filter((row) => symbolSchema.safeParse(row.symbol).success)
          .map((row) => ({
            ...row,
            market: DEFAULT_MARKET,
            instrumentType:
              findInCatalog(row.symbol, DEFAULT_MARKET)?.instrumentType === 'ETF'
                ? 'ETF'
                : type,
          })),
      );
    });
    if (this.panels.size === 0) {
      throw new IolError('IOL instrument lists are unavailable');
    }
    const bySymbol = new Map<string, Listed>();
    for (const rows of this.panels.values()) {
      for (const row of rows) bySymbol.set(row.symbol, row);
    }
    this.listing = {
      bySymbol,
      partial: this.panels.size < PANELS.length,
      expiresAt:
        this.now() + (answered === PANELS.length ? LIST_TTL_MS : PARTIAL_TTL_MS),
    };
    return this.listing;
  }
}
