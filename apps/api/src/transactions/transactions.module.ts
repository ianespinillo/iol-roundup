import { Module } from '@nestjs/common';
import { AllocationModule } from '../allocation/allocation.module.js';
import { CardsModule } from '../cards/cards.module.js';
import { MerchantsModule } from '../merchants/merchants.module.js';
import { RoundingModule } from '../rounding/rounding.module.js';
import { StrategiesModule } from '../strategies/strategies.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { PurchaseService } from './purchase.service.js';
import { TransactionsController } from './transactions.controller.js';
import { TransactionsService } from './transactions.service.js';

@Module({
  imports: [
    AllocationModule,
    CardsModule,
    MerchantsModule,
    RoundingModule,
    StrategiesModule,
    WalletModule,
  ],
  controllers: [TransactionsController],
  providers: [PurchaseService, TransactionsService],
  exports: [PurchaseService, TransactionsService],
})
export class TransactionsModule {}
