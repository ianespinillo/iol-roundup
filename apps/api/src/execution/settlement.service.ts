/*
 * Every money movement of an intent. Callers hold the user lock.
 * A PENDING intent has its money in INVESTABLE; an ORDERED or FAILED one has
 * the intent amount plus the order's `earmarkCents` in RESERVED.
 */
import { Injectable } from '@nestjs/common';
import {
  type ResidualPolicy,
  strategySnapshotSchema,
  type TransactionStatus,
} from '@iol-roundup/shared';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { DbTx } from '../db/db.js';
import {
  earmarks,
  investmentIntents,
  orders,
  positions,
  transactions,
} from '../db/schema.js';
import { type JournalLine, LedgerService } from '../wallet/ledger.service.js';
import type { ExecutionReport } from './broker.js';
import { addToEarmark } from './earmarks.js';
import { residualPolicy } from './residual-policy.js';

export type IntentRow = typeof investmentIntents.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;

/** Statuses that execution is allowed to move between. */
const EXECUTABLE: TransactionStatus[] = [
  'ALLOCATED',
  'EXECUTING',
  'SETTLED',
  'PARTIALLY_SETTLED',
  'FAILED',
];

@Injectable()
export class SettlementService {
  constructor(private readonly ledger: LedgerService) {}

  /** Not even one unit: the whole intent follows its leftover policy. */
  async keepWhole(tx: DbTx, intent: IntentRow): Promise<void> {
    const amount = intent.amountCents;
    const { policy, line } = await this.leftover(tx, intent, amount);
    await this.post(tx, intent.userId, intent.id, [
      { account: 'INVESTABLE', amountCents: -amount },
      line,
    ]);
    await tx
      .update(investmentIntents)
      .set({ status: 'RESIDUAL', residualCents: amount, residualPolicy: policy })
      .where(eq(investmentIntents.id, intent.id));
  }

  /** Reserves the intent, plus any earmark it is spending, for an order. */
  async reserve(
    tx: DbTx,
    intent: IntentRow,
    refId: string,
    earmarkCents: bigint,
  ): Promise<void> {
    await this.post(tx, intent.userId, refId, [
      { account: 'INVESTABLE', amountCents: -intent.amountCents },
      { account: 'EARMARKED', amountCents: -earmarkCents },
      { account: 'RESERVED', amountCents: intent.amountCents + earmarkCents },
    ]);
  }

  /** Undoes `reserve` after an order that bought nothing. */
  async release(tx: DbTx, intent: IntentRow, order: OrderRow): Promise<void> {
    const { amountCents, userId } = intent;
    await this.post(tx, userId, order.id, [
      {
        account: 'RESERVED',
        amountCents: -(amountCents + order.earmarkCents),
      },
      { account: 'INVESTABLE', amountCents },
      { account: 'EARMARKED', amountCents: order.earmarkCents },
    ]);
    await addToEarmark(tx, intent, order.earmarkCents, null);
  }

  /** Books a fill: the units to the subledger, the rest to the policy. */
  async settle(
    tx: DbTx,
    intent: IntentRow,
    order: OrderRow,
    report: ExecutionReport,
  ): Promise<void> {
    const reserved = intent.amountCents + order.earmarkCents;
    const price = report.avgPriceCents!;
    const cost = BigInt(report.filledQuantity) * price;
    const spent = cost + report.feesCents;
    if (spent > reserved) {
      throw new Error(`order ${order.id} cost more than was reserved`);
    }
    const { policy, line } = await this.leftover(tx, intent, reserved - spent);
    await this.post(tx, intent.userId, order.id, [
      { account: 'RESERVED', amountCents: -reserved },
      { account: 'MARKET', amountCents: cost },
      { account: 'FEES', amountCents: report.feesCents },
      line,
    ]);
    await tx
      .insert(positions)
      .values({
        userId: intent.userId,
        symbol: order.symbol,
        market: order.market,
        quantity: report.filledQuantity,
        costBasisCents: spent,
      })
      .onConflictDoUpdate({
        target: [positions.userId, positions.symbol, positions.market],
        set: {
          quantity: sql`${positions.quantity} + ${report.filledQuantity}`,
          costBasisCents: sql`${positions.costBasisCents} + ${spent}`,
        },
      });
    await tx
      .update(orders)
      .set({
        status: report.status === 'FILLED' ? 'FILLED' : 'CANCELLED',
        filledQuantity: report.filledQuantity,
        avgPriceCents: price,
        feesCents: report.feesCents,
        updatedAt: sql`now()`,
      })
      .where(eq(orders.id, order.id));
    await tx
      .update(investmentIntents)
      .set({
        status: 'DONE',
        residualCents: reserved - spent,
        residualPolicy: policy,
      })
      .where(eq(investmentIntents.id, intent.id));
  }

  /** Turns an earmark that reaches a unit into a pending intent. */
  async spendEarmark(
    tx: DbTx,
    transactionId: string,
    earmark: typeof earmarks.$inferSelect,
  ): Promise<string> {
    const { userId, symbol, market, amountCents, sourceRouteId } = earmark;
    const [intent] = await tx
      .insert(investmentIntents)
      .values({
        transactionId,
        userId,
        symbol,
        market,
        amountCents,
        reason: 'EARMARK',
        sourceRouteId,
      })
      .returning({ id: investmentIntents.id });
    await this.post(tx, userId, intent!.id, [
      { account: 'EARMARKED', amountCents: -amountCents },
      { account: 'INVESTABLE', amountCents },
    ]);
    await tx.delete(earmarks).where(eq(earmarks.id, earmark.id));
    return intent!.id;
  }

  /** The transaction status that its intents add up to (planning 4.3). */
  async refreshStatus(tx: DbTx, transactionId: string): Promise<void> {
    const [transaction] = await tx
      .select({ status: transactions.status })
      .from(transactions)
      .where(eq(transactions.id, transactionId));
    if (!transaction || !EXECUTABLE.includes(transaction.status)) return;
    const intents = await tx
      .select({ status: investmentIntents.status })
      .from(investmentIntents)
      .where(eq(investmentIntents.transactionId, transactionId));
    const [cancelled] = await tx
      .select({ id: orders.id })
      .from(orders)
      .innerJoin(investmentIntents, eq(investmentIntents.id, orders.intentId))
      .where(
        and(
          eq(investmentIntents.transactionId, transactionId),
          eq(orders.status, 'CANCELLED'),
          // One that bought nothing may since have been replaced.
          gt(orders.filledQuantity, 0),
        ),
      )
      .limit(1);
    const failed = intents.filter((intent) => intent.status === 'FAILED').length;
    let status: TransactionStatus = 'SETTLED';
    if (intents.some((i) => i.status === 'PENDING' || i.status === 'ORDERED')) {
      status = 'EXECUTING';
    } else if (failed === intents.length) {
      status = 'FAILED';
    } else if (failed > 0 || cancelled) {
      status = 'PARTIALLY_SETTLED';
    }
    await tx
      .update(transactions)
      .set({ status })
      .where(eq(transactions.id, transactionId));
  }

  /** Resolves the policy and records the earmark when it has a target. */
  private async leftover(
    tx: DbTx,
    intent: IntentRow,
    amountCents: bigint,
  ): Promise<{ policy: ResidualPolicy; line: JournalLine }> {
    const [transaction] = await tx
      .select({ snapshot: transactions.strategySnapshot })
      .from(transactions)
      .where(eq(transactions.id, intent.transactionId));
    const snapshot = strategySnapshotSchema.parse(transaction!.snapshot);
    const policy = residualPolicy(intent, snapshot);
    if (policy.mode === 'NEXT_TRANSACTION') {
      return { policy, line: { account: 'CARRY_OVER', amountCents } };
    }
    const sourceRouteId =
      intent.reason === 'ROUTE_NODE'
        ? (snapshot.route?.id ?? null)
        : intent.sourceRouteId;
    await addToEarmark(
      tx,
      { userId: intent.userId, symbol: policy.symbol, market: policy.market },
      amountCents,
      sourceRouteId,
    );
    return { policy, line: { account: 'EARMARKED', amountCents } };
  }

  private post(tx: DbTx, userId: string, refId: string, lines: JournalLine[]) {
    return this.ledger.post(tx, { userId, refId, refType: 'ORDER', lines });
  }
}
