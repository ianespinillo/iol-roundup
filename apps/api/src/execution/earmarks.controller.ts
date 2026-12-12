import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  earmarkListSchema,
  earmarkReleaseResponseSchema,
  idSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { EarmarksService } from './earmarks.service.js';

@Controller('earmarks')
export class EarmarksController {
  constructor(private readonly earmarks: EarmarksService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return z.encode(earmarkListSchema, {
      items: await this.earmarks.list(user.id),
    });
  }

  @Post(':id/release')
  @HttpCode(200)
  async release(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodPipe(idSchema)) id: string,
  ) {
    return z.encode(earmarkReleaseResponseSchema, {
      balances: await this.earmarks.release(user.id, id),
    });
  }
}
