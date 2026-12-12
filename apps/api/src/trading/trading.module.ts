import { Module } from '@nestjs/common';
import { ExecutionModule } from '../execution/execution.module.js';
import { IolAccountModule } from '../iol-account/iol-account.module.js';
import { TradingController } from './trading.controller.js';
import { TradingService } from './trading.service.js';

@Module({
  imports: [IolAccountModule, ExecutionModule],
  controllers: [TradingController],
  providers: [TradingService],
})
export class TradingModule {}
