import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/configure-app.js';
import { DB, type Db } from '../../src/db/db.js';

export async function createTestApp(
  customise: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<INestApplication<App>> {
  const moduleRef = await customise(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({
    logger: ['error'],
  });
  configureApp(app);
  await app.init();
  return app;
}

export function database(app: INestApplication): Db {
  return app.get<Db>(DB);
}

export async function resetDatabase(app: INestApplication): Promise<void> {
  const db = database(app);
  const tables = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const names = tables.rows.map((row) => `"${row.tablename}"`).join(', ');
  await db.execute(sql.raw(`TRUNCATE ${names} CASCADE`));
}

export const http = (app: INestApplication<App>) => request(app.getHttpServer());

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Comparator for sorting statuses in assertions. */
export const byValue = (a: unknown, b: unknown) =>
  String(a).localeCompare(String(b));
