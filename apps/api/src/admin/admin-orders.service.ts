import { Inject, Injectable } from '@nestjs/common';
import type { AdminOrder } from '@iol-roundup/shared';
import { desc, eq } from 'drizzle-orm';
import { DB, type Db } from '../db/db.js';
import { investmentIntents, orders } from '../db/schema.js';
import { toOrder } from '../transactions/transaction.mapper.js';

const LIMIT = 200;

@Injectable()
export class AdminOrdersService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** The newest orders of every user, or just one. */
  async list(orderId?: string): Promise<AdminOrder[]> {
    const rows = await this.db
      .select()
      .from(orders)
      .innerJoin(investmentIntents, eq(investmentIntents.id, orders.intentId))
      .where(orderId ? eq(orders.id, orderId) : undefined)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(LIMIT);
    return rows.map(({ orders: order, investment_intents: intent }) => ({
      ...toOrder(order),
      userId: intent.userId,
      transactionId: intent.transactionId,
      intentStatus: intent.status,
      rawResponse: order.rawResponse,
      needsReview: order.sendState === 'UNCONFIRMED',
    }));
  }
}
