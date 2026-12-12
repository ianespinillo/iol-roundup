import { Inject, Injectable } from '@nestjs/common';
import type { Earmark, WalletBalances } from '@iol-roundup/shared';
import { and, asc, eq } from 'drizzle-orm';
import { ApiException } from '../common/api-exception.js';
import { DB, type Db } from '../db/db.js';
import { earmarks } from '../db/schema.js';
import { withUserLock } from '../db/user-lock.js';
import { LedgerService } from '../wallet/ledger.service.js';
import { WalletService } from '../wallet/wallet.service.js';

@Injectable()
export class EarmarksService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly ledger: LedgerService,
    private readonly wallet: WalletService,
  ) {}

  async list(userId: string): Promise<Earmark[]> {
    const rows = await this.db
      .select()
      .from(earmarks)
      .where(eq(earmarks.userId, userId))
      .orderBy(asc(earmarks.symbol), asc(earmarks.market));
    return rows.map(({ userId: _owner, updatedAt, ...row }) => ({
      ...row,
      updatedAt: updatedAt.toISOString(),
    }));
  }

  /** The reserved money goes back to free `INVESTABLE` (planning 5.4). */
  release(userId: string, id: string): Promise<WalletBalances> {
    return withUserLock(this.db, userId, async (tx) => {
      const [row] = await tx
        .delete(earmarks)
        .where(and(eq(earmarks.id, id), eq(earmarks.userId, userId)))
        .returning();
      if (!row) {
        throw new ApiException(404, 'EARMARK_NOT_FOUND', 'Earmark not found');
      }
      await this.ledger.post(tx, {
        userId,
        refType: 'ADJUSTMENT',
        refId: id,
        lines: [
          { account: 'EARMARKED', amountCents: -row.amountCents },
          { account: 'INVESTABLE', amountCents: row.amountCents },
        ],
      });
      return this.wallet.balances(userId, tx);
    });
  }
}
