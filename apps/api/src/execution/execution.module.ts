import { Logger, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { IolAccountModule } from '../iol-account/iol-account.module.js';
import { IolClient } from '../iol/iol-client.js';
import { ReconciliationModule } from '../reconciliation/reconciliation.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { BROKER, PaperBroker } from './broker.js';
import { EarmarksController } from './earmarks.controller.js';
import { EarmarksService } from './earmarks.service.js';
import { ExecutionRunner } from './execution.runner.js';
import { ExecutionService } from './execution.service.js';
import { IolBroker } from './iol-broker.js';
import { ManualTradingService } from './manual-trading.service.js';
import { MARKET_CLOCK, marketClock } from './market-clock.js';
import { SettlementService } from './settlement.service.js';

@Module({
  imports: [ReconciliationModule, WalletModule, IolAccountModule],
  controllers: [EarmarksController],
  providers: [
    {
      provide: BROKER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        // Configuration refuses iol-sim without the switch and credentials.
        if (config.executionMode !== 'iol-sim') return new PaperBroker();
        new Logger('ExecutionModule').warn(
          `REAL ORDERS are sent to IOL, up to ${config.maxOrderCents} cents each`,
        );
        return new IolBroker(new IolClient(config.iol!), config);
      },
    },
    {
      provide: MARKET_CLOCK,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => marketClock(config.marketHours),
    },
    SettlementService,
    ExecutionService,
    ExecutionRunner,
    EarmarksService,
    ManualTradingService,
  ],
  exports: [ExecutionService, ManualTradingService],
})
export class ExecutionModule {}
