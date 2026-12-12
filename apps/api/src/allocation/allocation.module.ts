import { Module } from '@nestjs/common';
import { MerchantsModule } from '../merchants/merchants.module.js';
import { RoundingModule } from '../rounding/rounding.module.js';
import { StrategiesModule } from '../strategies/strategies.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import {
  INVESTMENT_ALLOCATOR,
  StrategyAllocator,
} from './investment-allocator.js';
import { PreviewController } from './preview.controller.js';
import { PreviewService } from './preview.service.js';

@Module({
  imports: [MerchantsModule, RoundingModule, StrategiesModule, WalletModule],
  controllers: [PreviewController],
  providers: [
    PreviewService,
    { provide: INVESTMENT_ALLOCATOR, useClass: StrategyAllocator },
  ],
  exports: [INVESTMENT_ALLOCATOR],
})
export class AllocationModule {}
