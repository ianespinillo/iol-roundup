import { Controller, Get, Query } from '@nestjs/common';
import {
  iolAccountSchema,
  iolActivityFiltersSchema,
  iolActivityListSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { IolAccountService } from './iol-account.service.js';

/**
 * The real IOL account of the demo (planning 2.1, one omnibus account).
 * Read-only: orders only leave from the `execution` module.
 */
@Controller('iol')
export class IolAccountController {
  constructor(private readonly service: IolAccountService) {}

  @Get('account')
  async account() {
    return z.encode(iolAccountSchema, await this.service.account());
  }

  @Get('activities')
  async activities(
    @Query(new ZodPipe(iolActivityFiltersSchema))
    filters: z.output<typeof iolActivityFiltersSchema>,
  ) {
    return z.encode(iolActivityListSchema, await this.service.activities(filters));
  }
}
