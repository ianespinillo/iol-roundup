import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export const DB = Symbol('DB');
export const PG_POOL = Symbol('PG_POOL');

export type Db = NodePgDatabase<typeof schema>;
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Either the pool backed database or an open transaction. */
export type DbExecutor = Db | DbTx;

export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({ connectionString, max: 10 });
}

export function createDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema });
}

/** True when `error` is a PostgreSQL unique violation, optionally of one constraint. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  let current = error as
    | { code?: string; constraint?: string; cause?: unknown }
    | undefined;
  while (current) {
    if (current.code === '23505') {
      return constraint === undefined || current.constraint === constraint;
    }
    current = current.cause as typeof current;
  }
  return false;
}
