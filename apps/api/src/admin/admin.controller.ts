import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  adminOrderListSchema,
  adminOrderSchema,
  idSchema,
  reconciliationSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { Roles } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ExecutionService } from '../execution/execution.service.js';
import { ReconciliationService } from '../reconciliation/reconciliation.service.js';
import { AdminOrdersService } from './admin-orders.service.js';

@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly orders: AdminOrdersService,
    private readonly execution: ExecutionService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  @Get('orders')
  async list() {
    return z.encode(adminOrderListSchema, { items: await this.orders.list() });
  }

  @Post('orders/:id/retry')
  @HttpCode(200)
  async retry(@Param('id', new ZodPipe(idSchema)) id: string) {
    await this.execution.retry(id);
    const [order] = await this.orders.list(id);
    return z.encode(adminOrderSchema, order!);
  }

  @Get('reconciliation')
  async check() {
    return z.encode(reconciliationSchema, await this.reconciliation.check());
  }
}
