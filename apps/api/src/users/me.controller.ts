import { Controller, Get } from '@nestjs/common';
import { meSchema } from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { StrategiesService } from '../strategies/strategies.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { UsersService } from './users.service.js';

@Controller('me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly wallet: WalletService,
    private readonly strategies: StrategiesService,
  ) {}

  @Get()
  async me(@CurrentUser() current: AuthUser) {
    const user = await this.users.findById(current.id);
    return z.encode(meSchema, {
      user: this.users.profile(user!),
      balances: await this.wallet.balances(current.id),
      strategy: await this.strategies.get(current.id),
    });
  }
}
