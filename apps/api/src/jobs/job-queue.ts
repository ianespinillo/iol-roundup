import type { DbExecutor } from '../db/db.js';

export const JOB_QUEUE = Symbol('JOB_QUEUE');

/** Payload of each job of planning 3.3. */
export interface JobData {
  'transaction.process': { transactionId: string };
  /** `attempt` counts the retries so far. */
  'order.place': { intentId: string; attempt: number };
  /** `errors` counts status requests that failed in a row. */
  'order.poll': { orderId: string; attempt: number; errors: number };
  'order.market-open': object;
  'reconciliation.daily': object;
}

export type JobName = keyof JobData;

export type JobHandlers = {
  [K in JobName]: (data: JobData[K]) => Promise<void>;
};

/** Every handler must be safe to run again with the same data. */
export interface JobQueue {
  /** Pass the open transaction, so the job exists only if it commits. */
  enqueue<K extends JobName>(
    db: DbExecutor,
    name: K,
    data: JobData[K],
    delaySeconds?: number,
  ): Promise<void>;
  /** Starts consuming. */
  work(handlers: JobHandlers): Promise<void>;
  stop(): Promise<void>;
}
