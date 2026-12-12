/** A route body: `[symbol, percent]` leaves under the root. */
export function routeBody(
  leaves: [symbol: string, percent: number][] = [
    ['SPY', 60],
    ['AAPL', 40],
  ],
  overrides: Record<string, unknown> = {},
) {
  return {
    name: 'Mi ruta',
    source: 'MANUAL',
    status: 'SAVED',
    graph: {
      nodes: [
        { id: 'root', type: 'root', label: 'Bolsa de inversión' },
        ...leaves.map(([symbol, percent], index) => ({
          id: `n${index + 1}`,
          type: 'instrument',
          symbol,
          market: 'bCBA',
          percent,
        })),
      ],
      edges: leaves.map((_, index) => ({ from: 'root', to: `n${index + 1}` })),
    },
    residual: { mode: 'NEXT_TRANSACTION' },
    ...overrides,
  };
}
