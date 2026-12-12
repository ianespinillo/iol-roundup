import { DEFAULT_MARKET, type InstrumentType } from '@iol-roundup/shared';
import type { InstrumentInfo } from './quote-provider.js';

interface CatalogEntry extends InstrumentInfo {
  /** Made-up price in cents, used by the fixture provider only. */
  priceCents: bigint;
}

const entry = (
  symbol: string,
  description: string,
  instrumentType: InstrumentType,
  priceCents: bigint,
): CatalogEntry => ({
  symbol,
  market: DEFAULT_MARKET,
  description,
  instrumentType,
  priceCents,
});

export const CATALOG: readonly CatalogEntry[] = [
  entry('SPY', 'SPDR S&P 500 ETF', 'CEDEAR', 2_074_000n),
  entry('QQQ', 'Invesco Nasdaq 100 ETF', 'CEDEAR', 3_200_000n),
  entry('AAPL', 'Apple', 'CEDEAR', 1_850_000n),
  entry('MELI', 'Mercado Libre', 'CEDEAR', 1_980_000n),
  entry('AMZN', 'Amazon', 'CEDEAR', 250_000n),
  entry('MCD', "McDonald's", 'CEDEAR', 1_500_000n),
  entry('KO', 'Coca-Cola', 'CEDEAR', 2_100_000n),
  entry('NFLX', 'Netflix', 'CEDEAR', 260_000n),
  entry('DISN', 'Walt Disney', 'CEDEAR', 1_200_000n),
  entry('SBUX', 'Starbucks', 'CEDEAR', 1_300_000n),
  entry('NKE', 'Nike', 'CEDEAR', 700_000n),
  entry('WMT', 'Walmart', 'CEDEAR', 800_000n),
  entry('GGAL', 'Grupo Financiero Galicia', 'ACCION', 750_000n),
  entry('YPFD', 'YPF', 'ACCION', 5_000_000n),
  // A money market fund stand-in: one unit per peso, bought by amount.
  entry('IOLPESOS', 'FCI money market en pesos (ficticio)', 'FCI', 100n),
];

export function findInCatalog(symbol: string, market: string) {
  return CATALOG.find((item) => item.symbol === symbol && item.market === market);
}

export function searchCatalog(query: string): InstrumentInfo[] {
  const needle = query.toLowerCase();
  return CATALOG.filter(
    (item) =>
      item.symbol.toLowerCase().includes(needle) ||
      item.description.toLowerCase().includes(needle),
  ).map(({ priceCents: _price, ...info }) => info);
}
