import { Injectable } from '@nestjs/common';
import { computeRounding, type Rounding, type Strategy } from '@iol-roundup/shared';

@Injectable()
export class RoundingService {
  /** What a purchase wants to invest under the user's strategy. */
  forPurchase(amountCents: bigint, strategy: Strategy): Rounding {
    return computeRounding(
      amountCents,
      strategy.roundingLevel,
      strategy.fixedAmountCents,
    );
  }
}
