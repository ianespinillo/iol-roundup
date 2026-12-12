import { and, eq, sql } from 'drizzle-orm';
import type { DbExecutor, DbTx } from '../db/db.js';
import { earmarks, routes } from '../db/schema.js';

export interface EarmarkKey {
  userId: string;
  symbol: string;
  market: string;
}

export async function findEarmark(db: DbExecutor, key: EarmarkKey) {
  const [row] = await db
    .select()
    .from(earmarks)
    .where(
      and(
        eq(earmarks.userId, key.userId),
        eq(earmarks.symbol, key.symbol),
        eq(earmarks.market, key.market),
      ),
    );
  return row;
}

/** Mirrors a credit to `EARMARKED`; the caller posts the journal. */
export async function addToEarmark(
  tx: DbTx,
  { userId, symbol, market }: EarmarkKey,
  amountCents: bigint,
  sourceRouteId: string | null,
): Promise<void> {
  if (amountCents === 0n) return;
  // The route may have been deleted since the purchase.
  const [route] = sourceRouteId
    ? await tx
        .select({ id: routes.id })
        .from(routes)
        .where(eq(routes.id, sourceRouteId))
    : [];
  const routeId = route?.id ?? null;
  await tx
    .insert(earmarks)
    .values({ userId, symbol, market, amountCents, sourceRouteId: routeId })
    .onConflictDoUpdate({
      target: [earmarks.userId, earmarks.symbol, earmarks.market],
      set: {
        amountCents: sql`${earmarks.amountCents} + ${amountCents}`,
        sourceRouteId: sql`COALESCE(${routeId}::uuid, ${earmarks.sourceRouteId})`,
        updatedAt: sql`now()`,
      },
    });
}
