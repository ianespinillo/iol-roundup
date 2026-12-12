import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { database } from './app.js';

/** Sum of every journal; the invariant is that all of them are zero. */
export async function journalSums(app: INestApplication): Promise<bigint[]> {
  const result = await database(app).execute<{ total: string }>(sql`
    SELECT SUM(amount_cents) AS total FROM ledger_entries GROUP BY journal_id
  `);
  return result.rows.map((row) => BigInt(row.total));
}
