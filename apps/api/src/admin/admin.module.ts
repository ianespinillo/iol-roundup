import { Module } from '@nestjs/common';
import { ExecutionModule } from '../execution/execution.module.js';
import { ReconciliationModule } from '../reconciliation/reconciliation.module.js';
import { AdminOrdersService } from './admin-orders.service.js';
import { AdminController } from './admin.controller.js';

@Module({
  imports: [ExecutionModule, ReconciliationModule],
  controllers: [AdminController],
  providers: [AdminOrdersService],
})
export class AdminModule {}
