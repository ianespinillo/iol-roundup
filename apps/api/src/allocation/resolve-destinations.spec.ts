import type { RouteGraph, StrategySnapshot } from '@iol-roundup/shared';
import { resolveDestinations } from './resolve-destinations.js';

const leaf = (id: string, symbol: string, percent: number) => ({
  id,
  type: 'instrument' as const,
  symbol,
  market: 'bCBA',
  percent,
});

/** SPY 34 %, KO 33 %, AAPL 33 %. */
const graph: RouteGraph = {
  nodes: [
    { id: 'root', type: 'root', label: 'root' },
    leaf('a', 'SPY', 34),
    leaf('b', 'KO', 33),
    leaf('c', 'AAPL', 33),
  ],
  edges: ['a', 'b', 'c'].map((to) => ({ from: 'root', to })),
};

function snapshot(
  mode: StrategySnapshot['strategy']['destinationMode'],
  { route = false, percent = 100 } = {},
): StrategySnapshot {
  return {
    strategy: {
      roundingLevel: 'CENTENA',
      fixedAmountCents: 0n,
      destinationMode: mode,
      merchantPercent: percent,
      fallbackResidual: { mode: 'NEXT_TRANSACTION' },
      defaultSymbol: 'QQQ',
      activeRouteId: null,
    },
    route: route
      ? {
          id: '00000000-0000-4000-8000-000000000000',
          name: 'r',
          version: 1,
          graph,
          residual: { mode: 'NEXT_TRANSACTION' },
        }
      : null,
  };
}

const merchant = { symbol: 'MCD', market: 'bCBA' };

const summary = (...args: Parameters<typeof resolveDestinations>) =>
  resolveDestinations(...args).map((d) => [d.symbol, d.amountCents, d.reason, d.routeNodeId]);

const byRoute = [
  ['SPY', 35n, 'ROUTE_NODE', 'a'],
  ['KO', 33n, 'ROUTE_NODE', 'b'],
  ['AAPL', 33n, 'ROUTE_NODE', 'c'],
];
const toDefault = [['QQQ', 101n, 'DEFAULT_ETF', null]];
const toMerchant = [['MCD', 101n, 'MERCHANT', null]];

describe('destination resolution (planning 5.2)', () => {
  it.each([
    ['MERCHANT_FIRST', merchant, true, toMerchant],
    ['MERCHANT_FIRST', merchant, false, toMerchant],
    ['MERCHANT_FIRST', null, true, byRoute],
    ['MERCHANT_FIRST', null, false, toDefault],
    ['ROUTE_ONLY', merchant, true, byRoute],
    ['ROUTE_ONLY', merchant, false, toDefault],
    ['ROUTE_ONLY', null, false, toDefault],
  ] as const)('%s, merchant %j, route %s', (mode, instrument, route, expected) => {
    expect(summary(101n, instrument, snapshot(mode, { route }))).toEqual(expected);
  });

  it('MERCHANT_PERCENT gives the merchant its share and routes the rest', () => {
    expect(
      summary(101n, merchant, snapshot('MERCHANT_PERCENT', { route: true, percent: 30 })),
    ).toEqual([
      ['MCD', 30n, 'MERCHANT', null],
      ['SPY', 25n, 'ROUTE_NODE', 'a'],
      ['KO', 23n, 'ROUTE_NODE', 'b'],
      ['AAPL', 23n, 'ROUTE_NODE', 'c'],
    ]);
  });

  it('MERCHANT_PERCENT without a route sends the rest to the default ETF', () => {
    expect(
      summary(101n, merchant, snapshot('MERCHANT_PERCENT', { percent: 30 })),
    ).toEqual([
      ['MCD', 30n, 'MERCHANT', null],
      ['QQQ', 71n, 'DEFAULT_ETF', null],
    ]);
  });

  it('MERCHANT_PERCENT routes everything when the merchant is not listed', () => {
    expect(
      summary(101n, null, snapshot('MERCHANT_PERCENT', { route: true, percent: 30 })),
    ).toEqual(byRoute);
  });

  it('drops empty shares and always adds up to the amount', () => {
    for (const percent of [0, 1, 50, 99, 100]) {
      for (const total of [1n, 2n, 101n, 54_960n]) {
        const destinations = resolveDestinations(
          total,
          merchant,
          snapshot('MERCHANT_PERCENT', { route: true, percent }),
        );
        expect(destinations.reduce((sum, d) => sum + d.amountCents, 0n)).toBe(total);
        expect(destinations.every((d) => d.amountCents > 0n)).toBe(true);
      }
    }
  });
});
