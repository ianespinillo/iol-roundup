import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { fromDrizzle, PgBoss } from 'pg-boss';
import type { DbExecutor } from '../db/db.js';
import type { JobData, JobHandlers, JobName, JobQueue } from './job-queue.js';

/** Minute-grained schedules, Argentina time. */
const SCHEDULES: Partial<Record<JobName, string>> = {
  'order.market-open': '* * * * *',
  // After the close, on weekdays.
  'reconciliation.daily': '0 18 * * 1-5',
};

/** The queue of planning 3.3, on the same PostgreSQL. */
export class PgBossQueue implements JobQueue {
  private readonly logger = new Logger(PgBossQueue.name);
  private readonly boss: PgBoss;

  constructor(connectionString: string) {
    this.boss = new PgBoss({ connectionString, max: 5 });
    this.boss.on('error', (error) => this.logger.error(error));
  }

  async enqueue<K extends JobName>(
    db: DbExecutor,
    name: K,
    data: JobData[K],
    delaySeconds = 0,
  ): Promise<void> {
    await this.boss.send(name, data, {
      startAfter: delaySeconds,
      db: fromDrizzle(db as Parameters<typeof fromDrizzle>[0], sql as never),
    });
  }

  async work(handlers: JobHandlers): Promise<void> {
    await this.boss.start();
    for (const name of Object.keys(handlers) as JobName[]) {
      // These retries cover crashes; business retries are in the handlers.
      await this.boss.createQueue(name, {
        retryLimit: 3,
        retryDelay: 2,
        retryBackoff: true,
      });
      const handle = handlers[name] as (data: object) => Promise<void>;
      await this.boss.work<object>(
        name,
        { pollingIntervalSeconds: 0.5 },
        async (jobs) => {
          for (const job of jobs) await handle(job.data);
        },
      );
    }
    for (const [name, cron] of Object.entries(SCHEDULES)) {
      await this.boss.schedule(name, cron, {}, {
        tz: 'America/Argentina/Buenos_Aires',
      });
    }
  }

  async stop(): Promise<void> {
    await this.boss.stop({ graceful: true, timeout: 5_000 });
  }
}
