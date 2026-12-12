import type { StrategySnapshot } from '@iol-roundup/shared';
import { residualPolicy } from './residual-policy.js';

const next = { mode: 'NEXT_TRANSACTION' as const };
const target = (symbol: string) => ({ mode: 'TARGET' as const, symbol, market: 'bCBA' });

const snapshot = {
  strategy: { fallbackResidual: target('FALLBACK') },
  route: {
    residual: target('ROUTE'),
    graph: {
      nodes: [
        { id: 'own', type: 'instrument', symbol: 'A', market: 'bCBA', percent: 50, residual: next },
        { id: 'plain', type: 'instrument', symbol: 'B', market: 'bCBA', percent: 50 },
      ],
      edges: [],
    },
  },
} as unknown as StrategySnapshot;

const intent = (reason: 'MERCHANT' | 'ROUTE_NODE' | 'DEFAULT_ETF' | 'EARMARK', routeNodeId: string | null = null) => ({
  reason,
  routeNodeId,
  symbol: 'MCD',
  market: 'bCBA',
});

describe('leftover policy order (planning 5.4)', () => {
  it('takes the policy of the leaf first, then of the route', () => {
    expect(residualPolicy(intent('ROUTE_NODE', 'own'), snapshot)).toEqual(next);
    expect(residualPolicy(intent('ROUTE_NODE', 'plain'), snapshot)).toEqual(target('ROUTE'));
  });

  it('uses the fallback for merchant and default ETF intents', () => {
    expect(residualPolicy(intent('MERCHANT'), snapshot)).toEqual(target('FALLBACK'));
    expect(residualPolicy(intent('DEFAULT_ETF'), snapshot)).toEqual(target('FALLBACK'));
  });

  it('keeps the leftover of an earmark order reserved for its symbol', () => {
    expect(residualPolicy(intent('EARMARK'), snapshot)).toEqual(target('MCD'));
  });
});
