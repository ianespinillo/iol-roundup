import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  adminOrderListSchema,
  adminOrderSchema,
  idSchema,
  mcpToolCallListSchema,
  reconciliationSchema,
  retryOrderSchema,
} from '@iol-roundup/shared';
import { desc } from 'drizzle-orm';
import { z } from 'zod';
import { Roles } from '../auth/decorators.js';
import { DB, type Db } from '../db/db.js';
import { mcpToolCalls } from '../db/schema.js';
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
    @Inject(DB) private readonly db: Db,
  ) {}

  /** Latest MCP tool calls, for auditing. */
  @Get('mcp')
  async mcpCalls() {
    const rows = await this.db
      .select()
      .from(mcpToolCalls)
      .orderBy(desc(mcpToolCalls.createdAt))
      .limit(100);
    return z.encode(mcpToolCallListSchema, {
      items: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    });
  }

  @Get('orders')
  async list() {
    return z.encode(adminOrderListSchema, { items: await this.orders.list() });
  }

  @Post('orders/:id/retry')
  @HttpCode(200)
  async retry(
    @Param('id', new ZodPipe(idSchema)) id: string,
    @Body(new ZodPipe(retryOrderSchema))
    { confirmedNotPlaced }: z.output<typeof retryOrderSchema>,
  ) {
    await this.execution.retry(id, confirmedNotPlaced);
    const [order] = await this.orders.list(id);
    return z.encode(adminOrderSchema, order!);
  }

  @Get('reconciliation')
  async check() {
    return z.encode(reconciliationSchema, await this.reconciliation.check());
  }
}
