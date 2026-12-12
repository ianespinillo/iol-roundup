import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';
import { WalletService } from './wallet.service.js';

@Module({
  providers: [LedgerService, WalletService],
  exports: [LedgerService, WalletService],
})
export class WalletModule {}
