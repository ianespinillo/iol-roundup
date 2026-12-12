import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { JOB_QUEUE, type JobQueue } from '../jobs/job-queue.js';
import { ReconciliationService } from '../reconciliation/reconciliation.service.js';
import { ExecutionService } from './execution.service.js';

/** Connects the jobs to their handlers for the life of the application. */
@Injectable()
export class ExecutionRunner implements OnApplicationBootstrap, OnModuleDestroy {
  constructor(
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
    private readonly execution: ExecutionService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.jobs.work({
      'transaction.process': (data) => this.execution.processTransaction(data),
      'order.place': (data) => this.execution.placeOrder(data),
      'order.poll': (data) => this.execution.pollOrder(data),
      'order.market-open': () => this.execution.releaseQueued(),
      'reconciliation.daily': () => this.reconciliation.daily(),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.jobs.stop();
  }
}
