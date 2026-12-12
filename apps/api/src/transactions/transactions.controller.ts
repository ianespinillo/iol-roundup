import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  idSchema,
  transactionDetailSchema,
  transactionFiltersSchema,
  transactionListSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { TransactionsService } from './transactions.service.js';

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(transactionFiltersSchema))
    filters: z.output<typeof transactionFiltersSchema>,
  ) {
    return z.encode(
      transactionListSchema,
      await this.transactions.list(user.id, filters),
    );
  }

  @Get(':id')
  async detail(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodPipe(idSchema)) id: string,
  ) {
    return z.encode(
      transactionDetailSchema,
      await this.transactions.detail(user.id, id),
    );
  }
}
