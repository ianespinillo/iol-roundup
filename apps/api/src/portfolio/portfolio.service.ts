import { Inject, Injectable } from '@nestjs/common';
import type { Portfolio, Position } from '@iol-roundup/shared';
import { asc, eq } from 'drizzle-orm';
import { DB, type Db } from '../db/db.js';
import { positions } from '../db/schema.js';
import { MarketService } from '../market/market.service.js';

/** The user's share of the omnibus account, valued at the last price. */
@Injectable()
export class PortfolioService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly market: MarketService,
  ) {}

  async get(userId: string): Promise<Portfolio> {
    const rows = await this.db
      .select()
      .from(positions)
      .where(eq(positions.userId, userId))
      .orderBy(asc(positions.symbol), asc(positions.market));
    const valued: Position[] = await Promise.all(
      rows.map(async ({ userId: _owner, ...row }) => {
        const quote = await this.market
          .quote(row.symbol, row.market)
          .catch(() => null);
        const price = quote?.lastCents ?? null;
        const value = price === null ? null : price * BigInt(row.quantity);
        return {
          ...row,
          marketPriceCents: price,
          marketValueCents: value,
          resultCents: value === null ? null : value - row.costBasisCents,
        };
      }),
    );
    return {
      positions: valued,
      totalCostCents: valued.reduce((sum, p) => sum + p.costBasisCents, 0n),
      // A position without a quote counts at cost, not at zero.
      totalValueCents: valued.reduce(
        (sum, p) => sum + (p.marketValueCents ?? p.costBasisCents),
        0n,
      ),
    };
  }
}
