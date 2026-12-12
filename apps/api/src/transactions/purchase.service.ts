import { Inject, Injectable } from '@nestjs/common';
import {
  type DeclineReason,
  fundingBreakdownSchema,
  type purchaseRequestSchema,
  strategySnapshotSchema,
  type TransactionDetail,
} from '@iol-roundup/shared';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  type AllocationContext,
  INVESTMENT_ALLOCATOR,
  type InvestmentAllocator,
} from '../allocation/investment-allocator.js';
import { type CardRow, CardsService } from '../cards/cards.service.js';
import { ApiException } from '../common/api-exception.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { DB, type Db, type DbTx } from '../db/db.js';
import { cards, transactions } from '../db/schema.js';
import { withUserLock } from '../db/user-lock.js';
import { MerchantsService } from '../merchants/merchants.service.js';
import { cover } from '../rounding/coverage.js';
import { RoundingService } from '../rounding/rounding.service.js';
import { StrategiesService } from '../strategies/strategies.service.js';
import { LedgerService } from '../wallet/ledger.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { TransactionsService } from './transactions.service.js';

type Purchase = z.output<typeof purchaseRequestSchema>;
type TransactionRow = typeof transactions.$inferSelect;

/** The daily limit resets at midnight in Argentina. */
const START_OF_DAY = sql`date_trunc('day', now() AT TIME ZONE 'America/Argentina/Buenos_Aires') AT TIME ZONE 'America/Argentina/Buenos_Aires'`;
/** Demo card: the bank leaves this much available after topping it up. */
const CARD_BUFFER_CENTS = 10_000_000n;

/**
 * Authorizes a purchase and covers its investment (planning 5.1), in one
 * database transaction under the user lock.
 */
@Injectable()
export class PurchaseService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(INVESTMENT_ALLOCATOR)
    private readonly allocator: InvestmentAllocator,
    private readonly cards: CardsService,
    private readonly merchants: MerchantsService,
    private readonly strategies: StrategiesService,
    private readonly rounding: RoundingService,
    private readonly ledger: LedgerService,
    private readonly wallet: WalletService,
    private readonly history: TransactionsService,
  ) {}

  async purchase(
    userId: string,
    idempotencyKey: string,
    input: Purchase,
  ): Promise<TransactionDetail> {
    return withUserLock(this.db, userId, async (tx) => {
      const transactionId =
        (await this.replay(tx, userId, idempotencyKey, input)) ??
        (await this.create(tx, userId, idempotencyKey, input));
      return this.history.detail(userId, transactionId, tx);
    });
  }

  /** A retry gets the stored result and moves nothing. */
  private async replay(
    tx: DbTx,
    userId: string,
    idempotencyKey: string,
    input: Purchase,
  ) {
    const [found] = await tx
      .select()
      .from(transactions)
      .innerJoin(cards, eq(cards.id, transactions.cardId))
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.idempotencyKey, idempotencyKey),
        ),
      );
    if (!found) return undefined;
    const same =
      found.transactions.merchantId === input.merchantId &&
      found.transactions.amountCents === input.amountCents &&
      (input.cardToken === undefined || found.cards.token === input.cardToken);
    if (!same) {
      throw new ApiException(
        409,
        'IDEMPOTENCY_KEY_REUSED',
        'That Idempotency-Key was used for a different purchase',
      );
    }
    return found.transactions.id;
  }

  private async create(
    tx: DbTx,
    userId: string,
    idempotencyKey: string,
    input: Purchase,
  ) {
    const card = await this.findCard(tx, userId, input.cardToken);
    await this.merchants.get(input.merchantId, tx);
    const snapshot = await this.strategies.snapshot(userId, tx);
    const rounding = this.rounding.forPurchase(
      input.amountCents,
      snapshot.strategy,
    );
    const declineReason = await this.declineReason(
      tx,
      userId,
      card,
      input.amountCents,
    );

    const [row] = await tx
      .insert(transactions)
      .values({
        userId,
        cardId: card.id,
        merchantId: input.merchantId,
        idempotencyKey,
        amountCents: input.amountCents,
        roundedCents: rounding.roundedCents,
        roundupCents: rounding.roundupCents,
        fixedCents: rounding.fixedCents,
        investableCents: 0n,
        carryInCents: 0n,
        strategySnapshot: z.encode(strategySnapshotSchema, snapshot),
        status: declineReason ? 'DECLINED' : 'AUTHORIZED',
        declineReason,
      })
      .returning();
    const transaction = row as TransactionRow;
    if (declineReason) return transaction.id;

    const investableCents = await this.settle(
      tx,
      transaction,
      rounding.requiredCents,
    );
    if (investableCents === 0n) {
      await this.allocator.review(tx, {
        transactionId: transaction.id,
        userId,
      });
      return transaction.id;
    }
    const context: AllocationContext = {
      transactionId: transaction.id,
      userId,
      merchantId: input.merchantId,
      amountCents: input.amountCents,
      investableCents,
      snapshot,
    };
    await this.allocator.allocate(tx, context);
    return transaction.id;
  }

  /** Pays the expense, then covers the investment. Returns what was set aside. */
  private async settle(
    tx: DbTx,
    transaction: TransactionRow,
    requiredCents: bigint,
  ): Promise<bigint> {
    const { userId, id: refId, amountCents } = transaction;
    const journal = { userId, refId, refType: 'PURCHASE' as const };
    if (this.config.cardUnlimited) await this.autoFundCard(tx, transaction);
    await this.ledger.post(tx, {
      ...journal,
      lines: [
        { account: 'SPENDABLE', amountCents: -amountCents },
        { account: 'MERCHANT', amountCents },
      ],
    });
    if (this.config.cardUnlimited) {
      return this.settleFromIol(tx, transaction, requiredCents);
    }

    const before = await this.wallet.balances(userId, tx);
    const coverage = cover(requiredCents, {
      spendable: before.spendableCents,
      carryOver: before.carryOverCents,
      investableFree: before.investableFreeCents,
    });
    const cancelled = coverage.shortfall > 0n;
    // Money already in INVESTABLE is only set aside, so it does not move.
    const moved = coverage.spendable + coverage.carryOver + coverage.carryIn;
    await this.ledger.post(tx, {
      ...journal,
      lines: [
        { account: 'SPENDABLE', amountCents: -coverage.spendable },
        {
          account: 'CARRY_OVER',
          amountCents: -(coverage.carryOver + coverage.carryIn),
        },
        { account: 'INVESTABLE', amountCents: moved },
      ],
    });

    const investableCents = cancelled ? 0n : requiredCents + coverage.carryIn;
    await tx
      .update(transactions)
      .set({
        status: cancelled ? 'INVESTMENT_CANCELLED' : 'ROUNDED',
        investableCents,
        carryInCents: coverage.carryIn,
        shortfallCents: coverage.shortfall,
        fundingBreakdown: z.encode(fundingBreakdownSchema, {
          requiredCents,
          spendableCents: coverage.spendable,
          carryOverCents: coverage.carryOver,
          investableCents: coverage.investableFree,
          carryInCents: coverage.carryIn,
          shortfallCents: coverage.shortfall,
          balancesBefore: {
            spendableCents: before.spendableCents,
            carryOverCents: before.carryOverCents,
            investableFreeCents: before.investableFreeCents,
          },
        }),
      })
      .where(eq(transactions.id, refId));
    return investableCents;
  }

  /** Demo bank: tops the card up when it cannot pay this purchase. */
  private async autoFundCard(
    tx: DbTx,
    transaction: TransactionRow,
  ): Promise<void> {
    const { userId, id: refId, amountCents } = transaction;
    const before = await this.wallet.balances(userId, tx);
    if (before.spendableCents >= amountCents) return;
    const credit = amountCents + CARD_BUFFER_CENTS - before.spendableCents;
    await this.ledger.post(tx, {
      userId,
      refId,
      refType: 'TOP_UP',
      lines: [
        { account: 'SPENDABLE', amountCents: credit },
        { account: 'FUNDING', amountCents: -credit },
      ],
    });
  }

  /** The round-up is funded by IOL, not by the demo card. */
  private async settleFromIol(
    tx: DbTx,
    transaction: TransactionRow,
    requiredCents: bigint,
  ): Promise<bigint> {
    const { userId, id: refId } = transaction;
    const before = await this.wallet.balances(userId, tx);
    const carryIn = before.carryOverCents;
    const investableCents = requiredCents + carryIn;
    await this.ledger.post(tx, {
      userId,
      refId,
      refType: 'PURCHASE',
      lines: [
        { account: 'FUNDING', amountCents: -requiredCents },
        { account: 'CARRY_OVER', amountCents: -carryIn },
        { account: 'INVESTABLE', amountCents: investableCents },
      ],
    });
    await tx
      .update(transactions)
      .set({
        status: 'ROUNDED',
        investableCents,
        carryInCents: carryIn,
        shortfallCents: 0n,
        fundingBreakdown: z.encode(fundingBreakdownSchema, {
          requiredCents,
          iolCents: requiredCents,
          spendableCents: 0n,
          carryOverCents: 0n,
          investableCents: 0n,
          carryInCents: carryIn,
          shortfallCents: 0n,
          balancesBefore: {
            spendableCents: before.spendableCents,
            carryOverCents: before.carryOverCents,
            investableFreeCents: before.investableFreeCents,
          },
        }),
      })
      .where(eq(transactions.id, refId));
    return investableCents;
  }

  private async findCard(
    tx: DbTx,
    userId: string,
    token: string | undefined,
  ): Promise<CardRow> {
    let card: CardRow | undefined;
    if (token === undefined) {
      card = await this.cards.findLive(userId, tx);
    } else {
      [card] = await tx
        .select()
        .from(cards)
        .where(and(eq(cards.token, token), eq(cards.userId, userId)));
    }
    if (!card) {
      throw new ApiException(404, 'CARD_NOT_FOUND', 'Card not found');
    }
    return card;
  }

  private async declineReason(
    tx: DbTx,
    userId: string,
    card: CardRow,
    amountCents: bigint,
  ): Promise<DeclineReason | null> {
    if (card.status === 'CANCELLED') return 'CARD_CANCELLED';
    if (card.status === 'FROZEN') return 'CARD_FROZEN';
    // The demo card is funded by the bank, so money never declines it.
    if (this.config.cardUnlimited) return null;
    const [today] = await tx
      .select({
        total: sql<string>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.cardId, card.id),
          ne(transactions.status, 'DECLINED'),
          sql`${transactions.createdAt} >= ${START_OF_DAY}`,
        ),
      );
    if (BigInt(today!.total) + amountCents > card.dailyLimitCents) {
      return 'DAILY_LIMIT';
    }
    const { spendableCents } = await this.wallet.balances(userId, tx);
    return spendableCents < amountCents ? 'INSUFFICIENT_FUNDS' : null;
  }
}
