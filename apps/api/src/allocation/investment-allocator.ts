import { Inject, Injectable } from '@nestjs/common';
import type { StrategySnapshot } from '@iol-roundup/shared';
import { eq } from 'drizzle-orm';
import type { DbTx } from '../db/db.js';
import { earmarks, investmentIntents, transactions } from '../db/schema.js';
import { JOB_QUEUE, type JobQueue } from '../jobs/job-queue.js';
import { MerchantsService } from '../merchants/merchants.service.js';
import { resolveDestinations } from './resolve-destinations.js';

export const INVESTMENT_ALLOCATOR = Symbol('INVESTMENT_ALLOCATOR');

export interface AllocationContext {
  transactionId: string;
  userId: string;
  merchantId: string;
  amountCents: bigint;
  /** Roundup, fixed amount and carried in leftover. Always positive. */
  investableCents: bigint;
  snapshot: StrategySnapshot;
}

/** Takes over a `ROUNDED` purchase. */
export interface InvestmentAllocator {
  /**
   * Runs inside the purchase's database transaction, with the user locked and
   * the money already in `INVESTABLE`. Inserts intents that add up to
   * `investableCents` and moves the purchase to `ALLOCATED`. Throwing rolls
   * the whole purchase back.
   */
  allocate(tx: DbTx, context: AllocationContext): Promise<void>;
  /**
   * Same transaction, for an approved purchase that invests nothing: its
   * processing still has to look at the earmarks (planning 5.4).
   */
  review(tx: DbTx, context: { transactionId: string; userId: string }): Promise<void>;
}

@Injectable()
export class StrategyAllocator implements InvestmentAllocator {
  constructor(
    private readonly merchants: MerchantsService,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
  ) {}

  async allocate(tx: DbTx, context: AllocationContext): Promise<void> {
    const { transactionId, userId, investableCents, snapshot } = context;
    const merchant = await this.merchants.get(context.merchantId, tx);
    const destinations = resolveDestinations(
      investableCents,
      merchant.instrument,
      snapshot,
    );
    await tx.insert(investmentIntents).values(
      destinations.map((destination) => ({
        transactionId,
        userId,
        ...destination,
      })),
    );
    await tx
      .update(transactions)
      .set({ status: 'ALLOCATED' })
      .where(eq(transactions.id, transactionId));
    // Enqueued in this transaction, so the job exists only if the purchase does.
    await this.jobs.enqueue(tx, 'transaction.process', { transactionId });
  }

  async review(
    tx: DbTx,
    { transactionId, userId }: { transactionId: string; userId: string },
  ): Promise<void> {
    const [earmark] = await tx
      .select({ id: earmarks.id })
      .from(earmarks)
      .where(eq(earmarks.userId, userId))
      .limit(1);
    if (earmark) {
      await this.jobs.enqueue(tx, 'transaction.process', { transactionId });
    }
  }
}
