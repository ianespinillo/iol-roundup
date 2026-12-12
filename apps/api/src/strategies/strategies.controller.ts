import { Body, Controller, Get, Put } from '@nestjs/common';
import { strategySchema, strategyUpdateSchema } from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { StrategiesService } from './strategies.service.js';

@Controller('strategy')
export class StrategiesController {
  constructor(private readonly strategies: StrategiesService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    return z.encode(strategySchema, await this.strategies.get(user.id));
  }

  @Put()
  async update(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(strategyUpdateSchema))
    body: z.output<typeof strategyUpdateSchema>,
  ) {
    return z.encode(
      strategySchema,
      await this.strategies.update(user.id, body),
    );
  }
}
