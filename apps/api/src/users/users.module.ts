import { Module } from '@nestjs/common';
import { StrategiesModule } from '../strategies/strategies.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { IDENTITY_VERIFIER, MockIdentityVerifier } from './identity-verifier.js';
import { MeController } from './me.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [WalletModule, StrategiesModule],
  controllers: [MeController],
  providers: [
    UsersService,
    { provide: IDENTITY_VERIFIER, useClass: MockIdentityVerifier },
  ],
  exports: [UsersService],
})
export class UsersModule {}
