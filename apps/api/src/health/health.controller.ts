import { Controller, Get, Inject, Res } from '@nestjs/common';
import { type Health, healthSchema } from '@iol-roundup/shared';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { Public } from '../auth/decorators.js';
import { DB, type Db } from '../db/db.js';
import {
  QUOTE_PROVIDER,
  type QuoteProvider,
} from '../market/quote-provider.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(QUOTE_PROVIDER) private readonly quotes: QuoteProvider,
  ) {}

  @Get()
  async health(
    @Res({ passthrough: true }) response: { status(code: number): unknown },
  ) {
    const postgres: Health['postgres'] = await this.db
      .execute(sql`SELECT 1`)
      .then(
        () => 'up' as const,
        () => 'down' as const,
      );
    const iol = await this.quotes.health().catch(() => 'down' as const);
    if (postgres === 'down') response.status(503);
    return z.encode(healthSchema, {
      status: postgres === 'up' && iol !== 'down' ? 'ok' : 'degraded',
      postgres,
      iol,
    });
  }
}
