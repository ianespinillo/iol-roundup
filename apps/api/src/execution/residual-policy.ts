import type {
  IntentReason,
  ResidualPolicy,
  StrategySnapshot,
} from '@iol-roundup/shared';

export interface PolicyIntent {
  reason: IntentReason;
  routeNodeId: string | null;
  symbol: string;
  market: string;
}

/**
 * Leaf, then route, then the strategy fallback (planning 5.4), always read from
 * the snapshot frozen on the purchase. What an earmark order does not spend
 * stays reserved for its symbol.
 */
export function residualPolicy(
  intent: PolicyIntent,
  { route, strategy }: StrategySnapshot,
): ResidualPolicy {
  if (intent.reason === 'EARMARK') {
    return { mode: 'TARGET', symbol: intent.symbol, market: intent.market };
  }
  if (intent.reason !== 'ROUTE_NODE' || !route) return strategy.fallbackResidual;
  const leaf = route.graph.nodes.find((node) => node.id === intent.routeNodeId);
  return (leaf?.type === 'instrument' && leaf.residual) || route.residual;
}
