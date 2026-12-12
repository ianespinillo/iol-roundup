/** Pure portfolio figures. Ratios are basis points computed with `bigint`. */
import type { Position, RouteGraph } from '@iol-roundup/shared';
import { effectiveWeights } from './graph-edit';

const valueOf = (position: Position) =>
  position.marketValueCents ?? position.costBasisCents;

/** Share of each symbol in the portfolio, in basis points. */
export function actualShares(positions: Position[]): Map<string, number> {
  const total = positions.reduce((sum, position) => sum + valueOf(position), 0n);
  const shares = new Map<string, number>();
  for (const position of positions) {
    const share = total === 0n ? 0 : Number((valueOf(position) * 10_000n) / total);
    shares.set(position.symbol, (shares.get(position.symbol) ?? 0) + share);
  }
  return shares;
}

export function compareWithRoute(positions: Position[], graph: RouteGraph) {
  const actual = actualShares(positions);
  const target = new Map<string, number>();
  for (const leaf of effectiveWeights(graph)) {
    target.set(leaf.symbol, (target.get(leaf.symbol) ?? 0) + leaf.basisPoints);
  }
  return [...new Set([...target.keys(), ...actual.keys()])].map((symbol) => ({
    symbol,
    actual: actual.get(symbol) ?? 0,
    target: target.get(symbol) ?? 0,
  }));
}

/** Percentage (0-100) of one unit already covered by an earmark. */
export function unitProgress(amountCents: bigint, priceCents: bigint): number {
  if (priceCents <= 0n) return 0;
  const percent = (amountCents * 100n) / priceCents;
  return Number(percent > 100n ? 100n : percent);
}
