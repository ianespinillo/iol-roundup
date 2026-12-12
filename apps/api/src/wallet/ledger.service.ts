import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  type AccountType,
  type LedgerRefType,
  SYSTEM_ACCOUNT_TYPES,
  USER_ACCOUNT_TYPES,
  type UserAccountType,
} from '@iol-roundup/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { DbExecutor, DbTx } from '../db/db.js';
import { ledgerEntries, walletAccounts } from '../db/schema.js';

export interface JournalLine {
  account: AccountType;
  /** Positive is a credit, negative is a debit. */
  amountCents: bigint;
}

export interface Journal {
  /** Owner of the user accounts in the lines; system accounts ignore it. */
  userId: string;
  refType: LedgerRefType;
  refId: string;
  lines: JournalLine[];
}

export class UnbalancedJournalError extends Error {}
export class InsufficientBalanceError extends Error {}

const isSystem = (type: AccountType) =>
  (SYSTEM_ACCOUNT_TYPES as readonly string[]).includes(type);

export type Balances = Record<UserAccountType, bigint>;

/** The only writer of `ledger_entries`. */
@Injectable()
export class LedgerService {
  /**
   * Records one journal. Callers must hold the user lock (`withUserLock`).
   * Zero lines are dropped; user accounts can never go negative.
   */
  async post(tx: DbTx, journal: Journal): Promise<string | null> {
    const lines = journal.lines.filter((line) => line.amountCents !== 0n);
    if (lines.length === 0) return null;
    const sum = lines.reduce((total, line) => total + line.amountCents, 0n);
    if (sum !== 0n) {
      throw new UnbalancedJournalError(`journal sums to ${sum}, not zero`);
    }

    const balances = await this.balances(tx, journal.userId);
    for (const line of lines) {
      if (isSystem(line.account)) continue;
      balances[line.account as UserAccountType] += line.amountCents;
    }
    const overdrawn = USER_ACCOUNT_TYPES.find((type) => balances[type] < 0n);
    if (overdrawn) {
      throw new InsufficientBalanceError(`${overdrawn} would go negative`);
    }

    const journalId = randomUUID();
    const rows = [];
    for (const line of lines) {
      const owner = isSystem(line.account) ? null : journal.userId;
      rows.push({
        journalId,
        accountId: await this.accountId(tx, owner, line.account),
        amountCents: line.amountCents,
        refType: journal.refType,
        refId: journal.refId,
      });
    }
    await tx.insert(ledgerEntries).values(rows);
    return journalId;
  }

  /** Balances are always the sum of the entries, never a stored figure. */
  async balances(db: DbExecutor, userId: string): Promise<Balances> {
    const rows = await db
      .select({
        type: walletAccounts.type,
        total: sql<string>`COALESCE(SUM(${ledgerEntries.amountCents}), 0)`,
      })
      .from(walletAccounts)
      .leftJoin(ledgerEntries, eq(ledgerEntries.accountId, walletAccounts.id))
      .where(eq(walletAccounts.userId, userId))
      .groupBy(walletAccounts.type);

    const balances = Object.fromEntries(
      USER_ACCOUNT_TYPES.map((type) => [type, 0n]),
    ) as Balances;
    for (const row of rows) {
      balances[row.type as UserAccountType] = BigInt(row.total);
    }
    return balances;
  }

  private async accountId(
    tx: DbTx,
    userId: string | null,
    type: AccountType,
  ): Promise<string> {
    await tx
      .insert(walletAccounts)
      .values({ userId, type })
      .onConflictDoNothing();
    const [account] = await tx
      .select({ id: walletAccounts.id })
      .from(walletAccounts)
      .where(
        and(
          userId === null
            ? isNull(walletAccounts.userId)
            : eq(walletAccounts.userId, userId),
          eq(walletAccounts.type, type),
        ),
      );
    return account!.id;
  }
}
