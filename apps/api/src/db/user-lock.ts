import { sql } from 'drizzle-orm';
import type { Db, DbTx } from './db.js';

/**
 * Runs `work` in a transaction holding a row lock on the user, so two
 * operations on the same wallet never read the same balance (planning 5.1).
 * Every code path that moves a user's money must go through this.
 */
export function withUserLock<T>(
  db: Db,
  userId: string,
  work: (tx: DbTx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`);
    return work(tx);
  });
}
