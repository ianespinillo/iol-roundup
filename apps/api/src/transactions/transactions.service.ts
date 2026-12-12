import { Inject, Injectable } from '@nestjs/common';
import type {
  TransactionDetail,
  TransactionFilters,
  TransactionList,
} from '@iol-roundup/shared';
import { and, asc, count, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { ApiException } from '../common/api-exception.js';
import { DB, type Db, type DbExecutor } from '../db/db.js';
import {
  investmentIntents,
  merchants,
  orders,
  transactions,
} from '../db/schema.js';
import { toTransaction, toTransactionDetail } from './transaction.mapper.js';

/** Read side. Every query is scoped by the owner. */
@Injectable()
export class TransactionsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async detail(
    userId: string,
    id: string,
    db: DbExecutor = this.db,
  ): Promise<TransactionDetail> {
    const [found] = await db
      .select()
      .from(transactions)
      .innerJoin(merchants, eq(merchants.id, transactions.merchantId))
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
    if (!found) {
      throw new ApiException(
        404,
        'TRANSACTION_NOT_FOUND',
        'Transaction not found',
      );
    }
    const intents = await db
      .select()
      .from(investmentIntents)
      .where(eq(investmentIntents.transactionId, id))
      .orderBy(asc(investmentIntents.createdAt), asc(investmentIntents.id));
    const orderRows = intents.length
      ? await db
          .select()
          .from(orders)
          .where(
            inArray(
              orders.intentId,
              intents.map((intent) => intent.id),
            ),
          )
          .orderBy(asc(orders.createdAt), asc(orders.id))
      : [];
    return toTransactionDetail(
      found.transactions,
      { id: found.merchants.id, name: found.merchants.name },
      intents,
      orderRows,
    );
  }

  async list(
    userId: string,
    filters: TransactionFilters,
  ): Promise<TransactionList> {
    const { page, pageSize, status, merchantId, from, to } = filters;
    const where = and(
      eq(transactions.userId, userId),
      status ? eq(transactions.status, status) : undefined,
      merchantId ? eq(transactions.merchantId, merchantId) : undefined,
      from ? gte(transactions.createdAt, new Date(from)) : undefined,
      to ? lte(transactions.createdAt, new Date(to)) : undefined,
    );
    const [totals] = await this.db
      .select({ total: count() })
      .from(transactions)
      .where(where);
    const rows = await this.db
      .select()
      .from(transactions)
      .innerJoin(merchants, eq(merchants.id, transactions.merchantId))
      .where(where)
      .orderBy(desc(transactions.createdAt), desc(transactions.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const intents = rows.length
      ? await this.db
          .select()
          .from(investmentIntents)
          .where(
            inArray(
              investmentIntents.transactionId,
              rows.map((row) => row.transactions.id),
            ),
          )
      : [];
    return {
      items: rows.map((row) =>
        toTransaction(
          row.transactions,
          { id: row.merchants.id, name: row.merchants.name },
          intents.filter(
            (intent) => intent.transactionId === row.transactions.id,
          ),
        ),
      ),
      page,
      pageSize,
      total: totals!.total,
    };
  }
}
