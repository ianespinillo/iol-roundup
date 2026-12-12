import { Body, Controller, Headers, Post, UseGuards } from '@nestjs/common';
import {
  IDEMPOTENCY_KEY_HEADER,
  idempotencyKeySchema,
  purchaseRequestSchema,
  transactionDetailSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PurchaseService } from '../transactions/purchase.service.js';
import { DemoModeGuard } from './demo-mode.guard.js';

/** The simulated POS. A declined purchase is a result, not an HTTP error. */
@UseGuards(DemoModeGuard)
@Controller('simulator')
export class SimulatorController {
  constructor(private readonly purchases: PurchaseService) {}

  @Post('purchase')
  async purchase(
    @CurrentUser() user: AuthUser,
    @Headers(IDEMPOTENCY_KEY_HEADER.toLowerCase()) key: unknown,
    @Body(new ZodPipe(purchaseRequestSchema))
    body: z.output<typeof purchaseRequestSchema>,
  ) {
    // Nest runs no pipes on headers, so it is validated here.
    const idempotencyKey = new ZodPipe(idempotencyKeySchema).transform(key);
    return z.encode(
      transactionDetailSchema,
      await this.purchases.purchase(user.id, idempotencyKey, body),
    );
  }
}
