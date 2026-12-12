import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { topUpRequestSchema, walletBalancesSchema } from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { WalletService } from './wallet.service.js';

@Controller('wallet')
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Post('top-up')
  @HttpCode(200)
  async topUp(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(topUpRequestSchema))
    body: z.output<typeof topUpRequestSchema>,
  ) {
    const balances = await this.wallet.topUp(user.id, body.amountCents);
    return z.encode(walletBalancesSchema, balances);
  }

  @Get('balances')
  async balances(@CurrentUser() user: AuthUser) {
    return z.encode(walletBalancesSchema, await this.wallet.balances(user.id));
  }
}
