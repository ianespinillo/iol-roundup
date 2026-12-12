import { Injectable } from '@nestjs/common';
import type { StrategySnapshot } from '@iol-roundup/shared';
import { eq } from 'drizzle-orm';
import type { DbTx } from '../db/db.js';
import { investmentIntents, transactions } from '../db/schema.js';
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
  /** Runs once the purchase is committed; the place to enqueue jobs. */
  afterCommit?(transactionId: string): Promise<void>;
}

@Injectable()
export class StrategyAllocator implements InvestmentAllocator {
  constructor(private readonly merchants: MerchantsService) {}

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
  }
}
