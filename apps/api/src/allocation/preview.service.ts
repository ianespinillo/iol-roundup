import { Inject, Injectable } from '@nestjs/common';
import type {
  strategyPreviewRequestSchema,
  StrategyPreview,
} from '@iol-roundup/shared';
import type { z } from 'zod';
import { DB, type Db } from '../db/db.js';
import { MerchantsService } from '../merchants/merchants.service.js';
import { cover } from '../rounding/coverage.js';
import { RoundingService } from '../rounding/rounding.service.js';
import { StrategiesService } from '../strategies/strategies.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { resolveDestinations } from './resolve-destinations.js';

/**
 * What a purchase would invest and where, without moving anything. It assumes
 * the purchase can be paid for; the carried leftover comes from the current
 * balances.
 */
@Injectable()
export class PreviewService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly strategies: StrategiesService,
    private readonly merchants: MerchantsService,
    private readonly rounding: RoundingService,
    private readonly wallet: WalletService,
  ) {}

  async preview(
    userId: string,
    { amountCents, merchantId }: z.output<typeof strategyPreviewRequestSchema>,
  ): Promise<StrategyPreview> {
    const merchant = await this.merchants.get(merchantId);
    const snapshot = await this.strategies.snapshot(userId, this.db);
    const rounding = this.rounding.forPurchase(amountCents, snapshot.strategy);
    const balances = await this.wallet.balances(userId);
    const spendable = balances.spendableCents - amountCents;
    const coverage = cover(rounding.requiredCents, {
      spendable: spendable > 0n ? spendable : 0n,
      carryOver: balances.carryOverCents,
      investableFree: balances.investableFreeCents,
    });
    const carryInCents =
      coverage.shortfall === 0n ? coverage.carryIn : balances.carryOverCents;
    // Nothing to add means the purchase invests nothing at all.
    const investableCents = rounding.requiredCents + carryInCents;
    return {
      amountCents,
      ...rounding,
      carryInCents,
      investableCents,
      destinations: resolveDestinations(
        investableCents,
        merchant.instrument,
        snapshot,
      ),
    };
  }
}
