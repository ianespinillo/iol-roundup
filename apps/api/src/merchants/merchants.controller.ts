import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import {
  idSchema,
  merchantInstrumentRequestSchema,
  merchantListSchema,
  merchantSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { Roles } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MerchantsService } from './merchants.service.js';

@Controller('merchants')
export class MerchantsController {
  constructor(private readonly merchants: MerchantsService) {}

  @Get()
  async list() {
    return z.encode(merchantListSchema, { items: await this.merchants.list() });
  }
}

@Roles('ADMIN')
@Controller('admin/merchants')
export class AdminMerchantsController {
  constructor(private readonly merchants: MerchantsService) {}

  @Put(':id/instrument')
  async setInstrument(
    @Param('id', new ZodPipe(idSchema)) id: string,
    @Body(new ZodPipe(merchantInstrumentRequestSchema))
    body: z.output<typeof merchantInstrumentRequestSchema>,
  ) {
    return z.encode(
      merchantSchema,
      await this.merchants.setInstrument(id, body),
    );
  }

  @Delete(':id/instrument')
  async removeInstrument(@Param('id', new ZodPipe(idSchema)) id: string) {
    return z.encode(
      merchantSchema,
      await this.merchants.removeInstrument(id),
    );
  }
}
