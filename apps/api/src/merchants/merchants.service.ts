import { Inject, Injectable } from '@nestjs/common';
import type { Merchant, MerchantInstrument } from '@iol-roundup/shared';
import { asc, eq } from 'drizzle-orm';
import { ApiException } from '../common/api-exception.js';
import { DB, type Db, type DbExecutor } from '../db/db.js';
import { merchantInstruments, merchants } from '../db/schema.js';

@Injectable()
export class MerchantsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(): Promise<Merchant[]> {
    return this.select(this.db);
  }

  async get(id: string, db: DbExecutor = this.db): Promise<Merchant> {
    const [merchant] = await this.select(db, id);
    if (!merchant) {
      throw new ApiException(404, 'MERCHANT_NOT_FOUND', 'Merchant not found');
    }
    return merchant;
  }

  async setInstrument(
    id: string,
    instrument: MerchantInstrument,
  ): Promise<Merchant> {
    await this.get(id);
    await this.db
      .insert(merchantInstruments)
      .values({ merchantId: id, ...instrument })
      .onConflictDoUpdate({
        target: merchantInstruments.merchantId,
        set: instrument,
      });
    return this.get(id);
  }

  async removeInstrument(id: string): Promise<Merchant> {
    await this.get(id);
    await this.db
      .delete(merchantInstruments)
      .where(eq(merchantInstruments.merchantId, id));
    return this.get(id);
  }

  private async select(db: DbExecutor, id?: string): Promise<Merchant[]> {
    const rows = await db
      .select()
      .from(merchants)
      .leftJoin(
        merchantInstruments,
        eq(merchantInstruments.merchantId, merchants.id),
      )
      .where(id ? eq(merchants.id, id) : undefined)
      .orderBy(asc(merchants.name));
    return rows.map(({ merchants: merchant, merchant_instruments: link }) => ({
      id: merchant.id,
      name: merchant.name,
      mcc: merchant.mcc,
      logoUrl: merchant.logoUrl,
      instrument: link
        ? {
            symbol: link.symbol,
            market: link.market,
            instrumentType: link.instrumentType,
          }
        : null,
    }));
  }
}
