import {
  DEFAULT_MARKET,
  type Destination,
  leafWeights,
  splitByWeight,
  type StrategySnapshot,
} from '@iol-roundup/shared';

export interface InstrumentRef {
  symbol: string;
  market: string;
}

/** The active route, or the default ETF when there is none. */
function byRoute(
  amountCents: bigint,
  { route, strategy }: StrategySnapshot,
): Destination[] {
  if (amountCents === 0n) return [];
  if (!route) {
    return [
      {
        symbol: strategy.defaultSymbol,
        market: DEFAULT_MARKET,
        amountCents,
        reason: 'DEFAULT_ETF',
        routeNodeId: null,
      },
    ];
  }
  return splitByWeight(amountCents, leafWeights(route.graph)).map((share) => ({
    symbol: share.node.symbol,
    market: share.node.market,
    amountCents: share.amountCents,
    reason: 'ROUTE_NODE',
    routeNodeId: share.node.id,
  }));
}

/** Where `amountCents` goes (planning 5.2). Shares add up to it exactly. */
export function resolveDestinations(
  amountCents: bigint,
  merchant: InstrumentRef | null,
  snapshot: StrategySnapshot,
): Destination[] {
  const { destinationMode, merchantPercent } = snapshot.strategy;
  if (!merchant || destinationMode === 'ROUTE_ONLY') {
    return byRoute(amountCents, snapshot);
  }
  const percent =
    destinationMode === 'MERCHANT_PERCENT' ? BigInt(merchantPercent) : 100n;
  const share = (amountCents * percent) / 100n;
  const toMerchant: Destination[] =
    share > 0n
      ? [
          {
            symbol: merchant.symbol,
            market: merchant.market,
            amountCents: share,
            reason: 'MERCHANT',
            routeNodeId: null,
          },
        ]
      : [];
  return [...toMerchant, ...byRoute(amountCents - share, snapshot)];
}
