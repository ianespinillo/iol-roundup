import type {
  JobData,
  JobHandlers,
  JobName,
  JobQueue,
} from '../../src/jobs/job-queue.js';

export interface QueuedJob<K extends JobName = JobName> {
  name: K;
  data: JobData[K];
  delaySeconds: number;
}

/** Jobs run only when a test asks, so their effects are deterministic. */
export class ManualQueue implements JobQueue {
  pending: QueuedJob[] = [];
  history: QueuedJob[] = [];
  private handlers?: JobHandlers;

  async enqueue<K extends JobName>(
    _db: unknown,
    name: K,
    data: JobData[K],
    delaySeconds = 0,
  ): Promise<void> {
    this.pending.push({ name, data, delaySeconds });
  }

  async work(handlers: JobHandlers): Promise<void> {
    this.handlers = handlers;
  }

  async stop(): Promise<void> {}

  run<K extends JobName>(name: K, data: JobData[K]): Promise<void> {
    return (this.handlers![name] as (input: JobData[K]) => Promise<void>)(data);
  }

  /** Runs the jobs waiting now, not the ones they enqueue. */
  async step(): Promise<number> {
    const batch = this.pending.splice(0);
    for (const job of batch) {
      this.history.push(job);
      await this.run(job.name, job.data);
    }
    return batch.length;
  }

  /** Runs jobs until none is left, ignoring delays. */
  async drain(): Promise<void> {
    for (let rounds = 0; (await this.step()) > 0; rounds += 1) {
      if (rounds > 100) throw new Error('jobs keep enqueueing themselves');
    }
  }

  reset(): void {
    this.pending = [];
    this.history = [];
  }
}
