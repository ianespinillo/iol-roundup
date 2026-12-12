import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { DemoModeGuard } from './demo-mode.guard.js';
import { SimulatorController } from './simulator.controller.js';

@Module({
  imports: [TransactionsModule],
  controllers: [SimulatorController],
  providers: [DemoModeGuard],
})
export class SimulatorModule {}
