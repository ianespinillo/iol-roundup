import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  strategyPreviewRequestSchema,
  strategyPreviewSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PreviewService } from './preview.service.js';

@Controller('strategy')
export class PreviewController {
  constructor(private readonly previews: PreviewService) {}

  @Post('preview')
  @HttpCode(200)
  async preview(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(strategyPreviewRequestSchema))
    body: z.output<typeof strategyPreviewRequestSchema>,
  ) {
    return z.encode(
      strategyPreviewSchema,
      await this.previews.preview(user.id, body),
    );
  }
}
