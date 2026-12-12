import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Reconciliation } from '@iol-roundup/shared';
import { inArray, sql } from 'drizzle-orm';
import { DB, type Db } from '../db/db.js';
import { orders, positions } from '../db/schema.js';

type Item = Reconciliation['items'][number];

/**
 * The omnibus account against the sum of the user subledgers. In paper mode
 * the omnibus account is the record of filled orders; IOL is never asked.
 */
@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(@Inject(DB) private readonly db: Db) {}

  async check(): Promise<Reconciliation> {
    // One snapshot, so a fill in between cannot look like a difference.
    const [omnibus, subledger] = await this.db.transaction(
      async (tx) => [
        await tx
          .select({
            symbol: orders.symbol,
            market: orders.market,
            total: sql<string>`SUM(${orders.filledQuantity})`,
          })
          .from(orders)
          // Working orders have not reached any subledger yet.
          .where(inArray(orders.status, ['FILLED', 'CANCELLED']))
          .groupBy(orders.symbol, orders.market),
        await tx
          .select({
            symbol: positions.symbol,
            market: positions.market,
            total: sql<string>`SUM(${positions.quantity})`,
          })
          .from(positions)
          .groupBy(positions.symbol, positions.market),
      ],
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );

    const items = new Map<string, Item>();
    const add = (
      rows: { symbol: string; market: string; total: string }[],
      side: 'omnibusQuantity' | 'subledgerQuantity',
    ) => {
      for (const { symbol, market, total } of rows) {
        const id = `${symbol}:${market}`;
        const item = items.get(id) ?? {
          symbol,
          market,
          omnibusQuantity: 0,
          subledgerQuantity: 0,
          difference: 0,
        };
        item[side] = Number(total);
        item.difference = item.omnibusQuantity - item.subledgerQuantity;
        items.set(id, item);
      }
    };
    add(omnibus!, 'omnibusQuantity');
    add(subledger!, 'subledgerQuantity');
    return {
      items: [...items.values()]
        .filter((item) => item.omnibusQuantity || item.subledgerQuantity)
        .sort((a, b) => a.symbol.localeCompare(b.symbol)),
      checkedAt: new Date().toISOString(),
    };
  }

  /** `reconciliation.daily`: reports every difference. */
  async daily(): Promise<void> {
    const { items } = await this.check();
    for (const item of items.filter((i) => i.difference !== 0)) {
      this.logger.warn(
        `reconciliation difference in ${item.symbol}: omnibus ${item.omnibusQuantity}, subledgers ${item.subledgerQuantity}`,
      );
    }
  }
}
