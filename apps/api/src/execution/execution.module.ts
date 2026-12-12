import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { ReconciliationModule } from '../reconciliation/reconciliation.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { BROKER, PaperBroker } from './broker.js';
import { EarmarksController } from './earmarks.controller.js';
import { EarmarksService } from './earmarks.service.js';
import { ExecutionRunner } from './execution.runner.js';
import { ExecutionService } from './execution.service.js';
import { MARKET_CLOCK, marketClock } from './market-clock.js';
import { SettlementService } from './settlement.service.js';

@Module({
  imports: [ReconciliationModule, WalletModule],
  controllers: [EarmarksController],
  providers: [
    // Configuration only accepts paper mode, so there is no other broker.
    { provide: BROKER, useClass: PaperBroker },
    {
      provide: MARKET_CLOCK,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => marketClock(config.marketHours),
    },
    SettlementService,
    ExecutionService,
    ExecutionRunner,
    EarmarksService,
  ],
  exports: [ExecutionService],
})
export class ExecutionModule {}
