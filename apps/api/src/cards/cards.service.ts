import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Card, CardStatusRequest, IssuedCard } from '@iol-roundup/shared';
import { and, eq, ne } from 'drizzle-orm';
import { ApiException } from '../common/api-exception.js';
import { DataProtection } from '../crypto/data-protection.js';
import { DB, type Db, type DbExecutor } from '../db/db.js';
import { cards, users } from '../db/schema.js';
import { withUserLock } from '../db/user-lock.js';
import { generatePan, TEST_BIN } from './pan.js';

/** $500.000 a day. */
export const DEFAULT_DAILY_LIMIT_CENTS = 50_000_000n;

export type CardRow = typeof cards.$inferSelect;

const notFound = () =>
  new ApiException(404, 'CARD_NOT_FOUND', 'Card not found');

@Injectable()
export class CardsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly protection: DataProtection,
  ) {}

  /** The returned PAN and CVV are never readable again. */
  issue(userId: string): Promise<IssuedCard> {
    return withUserLock(this.db, userId, async (tx) => {
      const [user] = await tx
        .select({ status: users.status })
        .from(users)
        .where(eq(users.id, userId));
      if (user?.status !== 'ACTIVE') {
        throw new ApiException(
          403,
          'USER_NOT_ACTIVE',
          'The identity has to be validated first',
        );
      }
      if (await this.findLive(userId, tx)) {
        throw new ApiException(
          409,
          'CARD_ALREADY_EXISTS',
          'There is already a card for this user',
        );
      }
      const pan = generatePan();
      const cvv = String(randomInt(1_000)).padStart(3, '0');
      const now = new Date();
      const [row] = await tx
        .insert(cards)
        .values({
          userId,
          token: `tok_${randomBytes(18).toString('base64url')}`,
          panEncrypted: this.protection.encrypt(pan),
          last4: pan.slice(-4),
          bin: TEST_BIN,
          expiryMonth: now.getUTCMonth() + 1,
          expiryYear: now.getUTCFullYear() + 3,
          // Keyed: a plain hash of three digits is reversed by trying them all.
          cvvHash: this.protection.hmac('cvv', `${pan}:${cvv}`),
          dailyLimitCents: DEFAULT_DAILY_LIMIT_CENTS,
        })
        .returning();
      return { card: toCard(row!), pan, cvv };
    });
  }

  /** The user's card that is not cancelled. */
  async findLive(
    userId: string,
    db: DbExecutor = this.db,
  ): Promise<CardRow | undefined> {
    const [row] = await db
      .select()
      .from(cards)
      .where(and(eq(cards.userId, userId), ne(cards.status, 'CANCELLED')));
    return row;
  }

  async current(userId: string): Promise<Card> {
    const row = await this.findLive(userId);
    if (!row) throw notFound();
    return toCard(row);
  }

  setStatus(
    userId: string,
    cardId: string,
    status: CardStatusRequest['status'],
  ): Promise<Card> {
    return withUserLock(this.db, userId, async (tx) => {
      const [row] = await tx
        .update(cards)
        .set({ status })
        .where(
          and(
            eq(cards.id, cardId),
            eq(cards.userId, userId),
            ne(cards.status, 'CANCELLED'),
          ),
        )
        .returning();
      if (!row) throw notFound();
      return toCard(row);
    });
  }
}

export function toCard(row: CardRow): Card {
  return {
    id: row.id,
    token: row.token,
    bin: row.bin,
    last4: row.last4,
    maskedPan: `**** **** **** ${row.last4}`,
    expiryMonth: row.expiryMonth,
    expiryYear: row.expiryYear,
    status: row.status,
    dailyLimitCents: row.dailyLimitCents,
  };
}
