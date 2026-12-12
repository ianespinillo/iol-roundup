import pg from 'pg';
import { runMigrations } from '../src/db/migrate.js';
import { testEnv } from './env.js';

/** Rebuilds the test database from the migrations once per run. */
export default async function setup(): Promise<void> {
  const url = testEnv.DATABASE_URL;
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('Refusing to reset a database whose name does not end in _test');
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(
    'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS pgboss CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;',
  );
  await client.end();
  await runMigrations(url);
}
