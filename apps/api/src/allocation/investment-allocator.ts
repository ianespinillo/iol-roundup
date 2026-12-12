import type { StrategySnapshot } from '@iol-roundup/shared';
import type { DbTx } from '../db/db.js';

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

/** Where stage 3 takes over a `ROUNDED` purchase. */
export interface InvestmentAllocator {
  /**
   * Runs inside the purchase's database transaction, with the user locked and
   * the money already in `INVESTABLE`. An implementation inserts intents that
   * add up to `investableCents` and moves the purchase to `ALLOCATED`.
   * Throwing rolls the whole purchase back.
   */
  allocate(tx: DbTx, context: AllocationContext): Promise<void>;
  /** Runs once the purchase is committed; the place to enqueue jobs. */
  afterCommit?(transactionId: string): Promise<void>;
}

/** Leaves the purchase in `ROUNDED` until allocation exists. */
export class NoopInvestmentAllocator implements InvestmentAllocator {
  async allocate(_tx: DbTx, _context: AllocationContext): Promise<void> {}
}
