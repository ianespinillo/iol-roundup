import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { JOB_QUEUE, type JobQueue } from '../src/jobs/job-queue.js';
import { createTestApp, database, resetDatabase } from './support/app.js';
import { holdings, quotes, richShopper, transaction } from './support/execution.js';
import { purchase } from './support/purchases.js';

describe('pg-boss queue', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp((builder) => builder, { realQueue: true });
    await resetDatabase(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const queued = async (name: string) => {
    const result = await database(app).execute<{ total: string }>(
      sql`SELECT COUNT(*) AS total FROM pgboss.job WHERE name = ${name}`,
    );
    return Number(result.rows[0]!.total);
  };

  it('takes a purchase to SETTLED on its own', async () => {
    quotes(app).setPrice('MCD', 10_000n);
    const shopper = await richShopper(app);

    const { body } = await purchase(app, shopper).expect(201);

    await vi.waitFor(
      async () => {
        expect((await transaction(app, shopper, body.id)).status).toBe('SETTLED');
      },
      { timeout: 20_000, interval: 250 },
    );
    expect(await holdings(app)).toEqual({ MCD: 5 });
  }, 30_000);

  it('drops the job when the transaction that enqueued it rolls back', async () => {
    const jobs = app.get<JobQueue>(JOB_QUEUE);
    const before = await queued('transaction.process');

    await expect(
      database(app).transaction(async (tx) => {
        await jobs.enqueue(tx, 'transaction.process', {
          transactionId: '00000000-0000-4000-8000-000000000000',
        });
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');

    expect(await queued('transaction.process')).toBe(before);
  });
});
