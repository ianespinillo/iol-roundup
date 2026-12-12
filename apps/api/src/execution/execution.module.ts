import { Logger, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { IolAccountModule } from '../iol-account/iol-account.module.js';
import type { IolAccountClient } from '../iol-account/iol-account-client.js';
import { IOL_ACCOUNT_CLIENT } from '../iol-account/iol-account.service.js';
import { ReconciliationModule } from '../reconciliation/reconciliation.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { BROKER, PaperBroker } from './broker.js';
import { EarmarksController } from './earmarks.controller.js';
import { EarmarksService } from './earmarks.service.js';
import { ExecutionRunner } from './execution.runner.js';
import { ExecutionService } from './execution.service.js';
import { IolDemoBroker } from './iol-demo-broker.js';
import { ManualTradingService } from './manual-trading.service.js';
import { MARKET_CLOCK, marketClock } from './market-clock.js';
import { SettlementService } from './settlement.service.js';

@Module({
  imports: [ReconciliationModule, WalletModule, IolAccountModule],
  controllers: [EarmarksController],
  providers: [
    {
      provide: BROKER,
      inject: [APP_CONFIG, IOL_ACCOUNT_CLIENT],
      useFactory: (config: AppConfig, client: IolAccountClient | null) => {
        // The round-up goes to the IOL demo account unless explicitly set to paper.
        if (config.roundupExecution === 'iol-demo') {
          if (!client) {
            throw new Error('ROUNDUP_EXECUTION=iol-demo needs IOL credentials');
          }
          new Logger('ExecutionModule').warn(
            `ROUND-UP ORDERS are sent to the IOL demo account, up to ${config.maxOrderCents} cents each`,
          );
          return new IolDemoBroker(client, config);
        }
        // The old explicit path also uses the same demo account.
        if (config.executionMode !== 'iol-sim') return new PaperBroker();
        if (!client) {
          throw new Error('EXECUTION_MODE=iol-sim needs IOL credentials');
        }
        new Logger('ExecutionModule').warn(
          `REAL ORDERS are sent to the IOL demo account, up to ${config.maxOrderCents} cents each`,
        );
        return new IolDemoBroker(client, config);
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
