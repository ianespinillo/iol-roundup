import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { USER_ACCOUNT_TYPES, type WalletBalances } from '@iol-roundup/shared';
import { and, eq, sql } from 'drizzle-orm';
import { DB, type Db, type DbExecutor, type DbTx } from '../db/db.js';
import {
  investmentIntents,
  transactions,
  walletAccounts,
} from '../db/schema.js';
import { withUserLock } from '../db/user-lock.js';
import { LedgerService } from './ledger.service.js';

@Injectable()
export class WalletService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly ledger: LedgerService,
  ) {}

  async createAccounts(tx: DbTx, userId: string): Promise<void> {
    await tx
      .insert(walletAccounts)
      .values(USER_ACCOUNT_TYPES.map((type) => ({ userId, type })));
  }

  /** Simulated funding of the prepaid wallet. */
  topUp(userId: string, amountCents: bigint): Promise<WalletBalances> {
    return withUserLock(this.db, userId, async (tx) => {
      await this.ledger.post(tx, {
        userId,
        refType: 'TOP_UP',
        refId: randomUUID(),
        lines: [
          { account: 'SPENDABLE', amountCents },
          { account: 'FUNDING', amountCents: -amountCents },
        ],
      });
      return this.balances(userId, tx);
    });
  }

  /**
   * `INVESTABLE` already spoken for (assumption A2): purchases rounded but not
   * yet allocated, plus intents still pending. Whoever moves a pending
   * intent's money out of `INVESTABLE` must change its status in the same
   * database transaction.
   */
  async committedInvestable(db: DbExecutor, userId: string): Promise<bigint> {
    const result = await db.execute<{ total: string }>(sql`
      SELECT
        (SELECT COALESCE(SUM(${transactions.investableCents}), 0)
           FROM ${transactions}
          WHERE ${and(eq(transactions.userId, userId), eq(transactions.status, 'ROUNDED'))})
        +
        (SELECT COALESCE(SUM(${investmentIntents.amountCents}), 0)
           FROM ${investmentIntents}
          WHERE ${and(eq(investmentIntents.userId, userId), eq(investmentIntents.status, 'PENDING'))})
        AS total
    `);
    return BigInt(result.rows[0]!.total);
  }

  async balances(
    userId: string,
    db: DbExecutor = this.db,
  ): Promise<WalletBalances> {
    const balances = await this.ledger.balances(db, userId);
    const committed = await this.committedInvestable(db, userId);
    const free = balances.INVESTABLE - committed;
    return {
      spendableCents: balances.SPENDABLE,
      investableCents: balances.INVESTABLE,
      investableFreeCents: free > 0n ? free : 0n,
      reservedCents: balances.RESERVED,
      carryOverCents: balances.CARRY_OVER,
      earmarkedCents: balances.EARMARKED,
    };
  }
}
