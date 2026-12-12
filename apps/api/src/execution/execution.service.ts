/*
 * The jobs of planning 3.3. Each one re-reads the state under the user lock and
 * does nothing when the work is already done, so running it twice is harmless.
 * This module is the only place that orders anything.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { ApiException } from '../common/api-exception.js';
import { DB, type Db, type DbTx } from '../db/db.js';
import {
  earmarks,
  investmentIntents,
  orders,
  transactions,
} from '../db/schema.js';
import { withUserLock } from '../db/user-lock.js';
import { JOB_QUEUE, type JobData, type JobQueue } from '../jobs/job-queue.js';
import { MarketService } from '../market/market.service.js';
import type { InstrumentQuote } from '../market/quote-provider.js';
import { BROKER, type Broker } from './broker.js';
import { findEarmark } from './earmarks.js';
import { MARKET_CLOCK, type MarketClock } from './market-clock.js';
import { planOrder } from './pricing.js';
import {
  type IntentRow,
  type OrderRow,
  SettlementService,
} from './settlement.service.js';

/** Retries after the first try (planning stage 4). */
const MAX_RETRIES = 3;
const backoffSeconds = (retry: number) => 2 ** retry;
const PARTIAL_POLL_SECONDS = 5;

const isWorking = (order: OrderRow) =>
  order.status === 'SENT' || order.status === 'PARTIAL';
const isOpenIntent = (intent: IntentRow) =>
  intent.status === 'PENDING' || intent.status === 'ORDERED';
const key = (item: { symbol: string; market: string }) =>
  `${item.market}:${item.symbol}`;
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

@Injectable()
export class ExecutionService {
  private readonly logger = new Logger(ExecutionService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
    @Inject(BROKER) private readonly broker: Broker,
    @Inject(MARKET_CLOCK) private readonly clock: MarketClock,
    private readonly market: MarketService,
    private readonly settlement: SettlementService,
  ) {}

  /** `transaction.process`: hands each pending intent to `order.place`. */
  async processTransaction({
    transactionId,
  }: JobData['transaction.process']): Promise<void> {
    const [found] = await this.db
      .select({ userId: transactions.userId })
      .from(transactions)
      .where(eq(transactions.id, transactionId));
    if (!found) return;
    await withUserLock(this.db, found.userId, async (tx) => {
      const pending = await tx
        .select({ id: investmentIntents.id })
        .from(investmentIntents)
        .where(
          and(
            eq(investmentIntents.transactionId, transactionId),
            eq(investmentIntents.status, 'PENDING'),
          ),
        );
      for (const { id } of pending) await this.enqueuePlace(tx, id, 0);
      await tx
        .update(transactions)
        .set({ status: 'EXECUTING' })
        .where(
          and(
            eq(transactions.id, transactionId),
            eq(transactions.status, 'ALLOCATED'),
          ),
        );
    });
    await this.sweepEarmarks(found.userId, transactionId);
  }

  /** `order.place`: orders a pending intent, or sends a queued order. */
  async placeOrder({ intentId, attempt }: JobData['order.place']): Promise<void> {
    const intent = await this.intent(this.db, intentId);
    if (!intent || !isOpenIntent(intent)) return;
    try {
      // Quoted before locking: no user waits on the market data provider.
      const quote = await this.market.quote(intent.symbol, intent.market);
      if (!quote) throw new Error(`no quote for ${intent.symbol}`);
      await withUserLock(this.db, intent.userId, async (tx) => {
        const current = (await this.intent(tx, intentId))!;
        if (current.status === 'PENDING') {
          await this.open(tx, current, quote, attempt);
        } else if (current.status === 'ORDERED') {
          await this.sendQueued(tx, current, quote, attempt);
        }
      });
    } catch (error) {
      await this.placementFailed(intent, attempt, error);
    }
    await this.sweepEarmarks(intent.userId, intent.transactionId);
  }

  /** `order.poll`: follows an order to its final state. */
  async pollOrder({
    orderId,
    attempt,
    errors,
  }: JobData['order.poll']): Promise<void> {
    const order = await this.order(this.db, orderId);
    if (!order || !isWorking(order)) return;
    const intent = (await this.intent(this.db, order.intentId))!;
    if (intent.status !== 'ORDERED') return;

    /** Runs `work` only if the order is still waiting for an answer. */
    const whileWorking = (
      work: (tx: DbTx, current: OrderRow, owner: IntentRow) => Promise<void>,
    ) =>
      withUserLock(this.db, intent.userId, async (tx) => {
        const current = (await this.order(tx, orderId))!;
        const owner = (await this.intent(tx, intent.id))!;
        if (!isWorking(current) || owner.status !== 'ORDERED') return;
        await work(tx, current, owner);
        await this.settlement.refreshStatus(tx, owner.transactionId);
      });

    try {
      const report = await this.broker.status(order);
      await whileWorking(async (tx, current, owner) => {
        const rawResponse = {
          ...(current.rawResponse as object),
          report: report.raw,
        };
        if (report.status === 'PARTIAL') {
          await tx
            .update(orders)
            .set({
              status: 'PARTIAL',
              filledQuantity: report.filledQuantity,
              avgPriceCents: report.avgPriceCents,
              rawResponse,
              updatedAt: sql`now()`,
            })
            .where(eq(orders.id, orderId));
          await this.jobs.enqueue(
            tx,
            'order.poll',
            { orderId, attempt, errors: 0 },
            PARTIAL_POLL_SECONDS,
          );
        } else if (report.filledQuantity > 0) {
          await tx
            .update(orders)
            .set({ rawResponse })
            .where(eq(orders.id, orderId));
          await this.settlement.settle(tx, owner, current, report);
        } else {
          await this.rejected(tx, owner, current, attempt, rawResponse);
        }
      });
    } catch (error) {
      this.logger.warn(`status of order ${orderId}: ${message(error)}`);
      await whileWorking(async (tx, _current, owner) => {
        if (errors < MAX_RETRIES) {
          await this.jobs.enqueue(
            tx,
            'order.poll',
            { orderId, attempt, errors: errors + 1 },
            backoffSeconds(errors + 1),
          );
        } else {
          // The order stays SENT: it may have filled, so nothing is released.
          await this.fail(tx, owner, `unknown status of order ${orderId}`);
        }
      });
    }
    await this.sweepEarmarks(intent.userId, intent.transactionId);
  }

  /** `order.market-open`: releases the orders queued while closed. */
  async releaseQueued(): Promise<void> {
    if (!this.clock.isOpen()) return;
    const queued = await this.db
      .select({ intentId: orders.intentId })
      .from(orders)
      .where(eq(orders.status, 'QUEUED_MARKET_CLOSED'));
    for (const { intentId } of queued) {
      await this.enqueuePlace(this.db, intentId, 0);
    }
  }

  /**
   * Admin retry of a `FAILED` intent. An order that may have filled is only
   * asked about again; one that bought nothing is replaced by a new one.
   */
  async retry(orderId: string): Promise<void> {
    const order = await this.order(this.db, orderId);
    if (!order) {
      throw new ApiException(404, 'ORDER_NOT_FOUND', 'Order not found');
    }
    const { userId } = (await this.intent(this.db, order.intentId))!;
    await withUserLock(this.db, userId, async (tx) => {
      const intent = (await this.intent(tx, order.intentId))!;
      const latest = (await this.lastOrder(tx, intent.id))!;
      if (intent.status !== 'FAILED' || latest.id !== orderId) {
        throw new ApiException(
          409,
          'NOT_RETRYABLE',
          'Only the last order of a failed intent can be retried',
        );
      }
      const working = isWorking(latest);
      await tx
        .update(investmentIntents)
        .set({ status: working ? 'ORDERED' : 'PENDING' })
        .where(eq(investmentIntents.id, intent.id));
      if (working) {
        await this.jobs.enqueue(tx, 'order.poll', {
          orderId,
          attempt: 0,
          errors: 0,
        });
      } else {
        await this.settlement.release(tx, intent, latest);
        await this.enqueuePlace(tx, intent.id, 0);
      }
      await this.settlement.refreshStatus(tx, intent.transactionId);
    });
  }

  private async open(
    tx: DbTx,
    intent: IntentRow,
    quote: InstrumentQuote,
    attempt: number,
  ): Promise<void> {
    const earmark = await findEarmark(tx, intent);
    const price = quote.askCents ?? quote.lastCents;
    const plan = planOrder(
      intent.amountCents + (earmark?.amountCents ?? 0n),
      price,
      quote.instrumentType,
    );
    if (plan.quantity === 0) {
      await this.settlement.keepWhole(tx, intent);
    } else {
      const earmarkCents = earmark?.amountCents ?? 0n;
      const [order] = await tx
        .insert(orders)
        .values({
          intentId: intent.id,
          symbol: intent.symbol,
          market: intent.market,
          ...plan,
          earmarkCents,
          status: 'QUEUED_MARKET_CLOSED',
        })
        .returning();
      await this.settlement.reserve(tx, intent, order!.id, earmarkCents);
      if (earmark) {
        await tx.delete(earmarks).where(eq(earmarks.id, earmark.id));
      }
      await tx
        .update(investmentIntents)
        .set({ status: 'ORDERED' })
        .where(eq(investmentIntents.id, intent.id));
      if (this.accepts(quote)) {
        await this.send(tx, intent, order!, quote, attempt);
      }
    }
    await this.settlement.refreshStatus(tx, intent.transactionId);
  }

  private async sendQueued(
    tx: DbTx,
    intent: IntentRow,
    quote: InstrumentQuote,
    attempt: number,
  ): Promise<void> {
    const order = await this.lastOrder(tx, intent.id);
    if (order?.status !== 'QUEUED_MARKET_CLOSED' || !this.accepts(quote)) return;
    await this.send(tx, intent, order, quote, attempt);
    await this.settlement.refreshStatus(tx, intent.transactionId);
  }

  /** Funds are subscribed at any time; the rest needs the market open. */
  private accepts(quote: InstrumentQuote): boolean {
    return quote.instrumentType === 'FCI' || this.clock.isOpen();
  }

  /*
   * The paper broker has no side effects, so placing inside the transaction is
   * exactly once. A real broker would need a client order id instead.
   */
  private async send(
    tx: DbTx,
    intent: IntentRow,
    order: OrderRow,
    quote: InstrumentQuote,
    attempt: number,
  ): Promise<void> {
    const placement = await this.broker.place(order, quote);
    const rawResponse = { placement: placement.raw };
    if (!placement.accepted) {
      await this.rejected(tx, intent, order, attempt, rawResponse);
      return;
    }
    await tx
      .update(orders)
      .set({ status: 'SENT', rawResponse, updatedAt: sql`now()` })
      .where(eq(orders.id, order.id));
    await this.jobs.enqueue(tx, 'order.poll', {
      orderId: order.id,
      attempt,
      errors: 0,
    });
  }

  /** The order bought nothing: try again with a new one, or give up. */
  private async rejected(
    tx: DbTx,
    intent: IntentRow,
    order: OrderRow,
    attempt: number,
    rawResponse: object,
  ): Promise<void> {
    await tx
      .update(orders)
      .set({ status: 'REJECTED', rawResponse, updatedAt: sql`now()` })
      .where(eq(orders.id, order.id));
    if (attempt >= MAX_RETRIES) {
      await this.fail(tx, intent, `order ${order.id} rejected`);
      return;
    }
    await this.settlement.release(tx, intent, order);
    await tx
      .update(investmentIntents)
      .set({ status: 'PENDING' })
      .where(eq(investmentIntents.id, intent.id));
    await this.enqueuePlace(tx, intent.id, attempt + 1);
  }

  private async placementFailed(
    intent: IntentRow,
    attempt: number,
    error: unknown,
  ): Promise<void> {
    this.logger.warn(`placing intent ${intent.id}: ${message(error)}`);
    await withUserLock(this.db, intent.userId, async (tx) => {
      const current = (await this.intent(tx, intent.id))!;
      if (!isOpenIntent(current)) return;
      if (attempt < MAX_RETRIES) {
        await this.enqueuePlace(tx, current.id, attempt + 1);
        return;
      }
      const rawResponse = { error: message(error) };
      if (current.status === 'PENDING') {
        // A rejected order of nothing, so the admin sees it and can retry.
        const [order] = await tx
          .insert(orders)
          .values({
            intentId: current.id,
            symbol: current.symbol,
            market: current.market,
            quantity: 0,
            limitPriceCents: 0n,
            status: 'REJECTED',
            rawResponse,
          })
          .returning();
        await this.settlement.reserve(tx, current, order!.id, 0n);
      } else {
        const order = await this.lastOrder(tx, current.id);
        await tx
          .update(orders)
          .set({ status: 'REJECTED', rawResponse, updatedAt: sql`now()` })
          .where(eq(orders.id, order!.id));
      }
      await this.fail(tx, current, message(error));
      await this.settlement.refreshStatus(tx, current.transactionId);
    });
  }

  private async fail(tx: DbTx, intent: IntentRow, reason: string) {
    await tx
      .update(investmentIntents)
      .set({ status: 'FAILED' })
      .where(eq(investmentIntents.id, intent.id));
    this.logger.error(`intent ${intent.id} FAILED, needs review: ${reason}`);
  }

  /**
   * Orders every earmark that pays for a unit (planning 5.4). A symbol with a
   * pending intent is left alone: that intent will take the earmark along.
   */
  private async sweepEarmarks(
    userId: string,
    transactionId: string,
  ): Promise<void> {
    const candidates = await this.db
      .select()
      .from(earmarks)
      .where(eq(earmarks.userId, userId));
    if (candidates.length === 0) return;
    const quotes = new Map<string, InstrumentQuote>();
    for (const earmark of candidates) {
      const quote = await this.market
        .quote(earmark.symbol, earmark.market)
        .catch(() => null);
      if (quote) quotes.set(key(earmark), quote);
    }
    await withUserLock(this.db, userId, async (tx) => {
      const pending = await tx
        .select()
        .from(investmentIntents)
        .where(
          and(
            eq(investmentIntents.userId, userId),
            eq(investmentIntents.status, 'PENDING'),
          ),
        );
      const waiting = new Set(pending.map(key));
      const rows = await tx
        .select()
        .from(earmarks)
        .where(eq(earmarks.userId, userId));
      let spent = false;
      for (const earmark of rows) {
        const quote = quotes.get(key(earmark));
        if (!quote || waiting.has(key(earmark))) continue;
        const price = quote.askCents ?? quote.lastCents;
        const plan = planOrder(
          earmark.amountCents,
          price,
          quote.instrumentType,
        );
        if (plan.quantity === 0) continue;
        const intentId = await this.settlement.spendEarmark(
          tx,
          transactionId,
          earmark,
        );
        await this.enqueuePlace(tx, intentId, 0);
        spent = true;
      }
      if (spent) await this.settlement.refreshStatus(tx, transactionId);
    });
  }

  private enqueuePlace(db: Db | DbTx, intentId: string, attempt: number) {
    return this.jobs.enqueue(
      db,
      'order.place',
      { intentId, attempt },
      attempt === 0 ? 0 : backoffSeconds(attempt),
    );
  }

  private async intent(db: Db | DbTx, id: string) {
    const [row] = await db
      .select()
      .from(investmentIntents)
      .where(eq(investmentIntents.id, id));
    return row;
  }

  private async order(db: Db | DbTx, id: string) {
    const [row] = await db.select().from(orders).where(eq(orders.id, id));
    return row;
  }

  private async lastOrder(db: Db | DbTx, intentId: string) {
    const [row] = await db
      .select()
      .from(orders)
      .where(eq(orders.intentId, intentId))
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(1);
    return row;
  }
}
