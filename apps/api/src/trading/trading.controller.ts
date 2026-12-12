import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  symbolSchema,
  tradingAssetDetailSchema,
  tradingAssetListSchema,
  tradingAssetQuerySchema,
  tradingAssetTypeListSchema,
  tradingAssetsQuerySchema,
  tradingCancelSchema,
  tradingConfigSchema,
  tradingCountryQuerySchema,
  tradingEstimateSchema,
  tradingOrderInputSchema,
  tradingOrderResultSchema,
  tradingOrderStatusQuerySchema,
  tradingOrderStatusSchema,
  tradingPanelListSchema,
  tradingPanelsQuerySchema,
  tradingQuoteQuerySchema,
  tradingQuoteSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { TradingService } from './trading.service.js';

const ORDER_ID = z.string().regex(/^[A-Za-z0-9._-]{1,80}$/);

/** Market data for the Operar screen; orders go through the same service. */
@Controller('trading')
export class TradingController {
  constructor(private readonly service: TradingService) {}

  @Get('config')
  config() {
    return z.encode(tradingConfigSchema, this.service.config());
  }

  @Get('types')
  async types(
    @Query(new ZodPipe(tradingCountryQuerySchema))
    query: z.output<typeof tradingCountryQuerySchema>,
  ) {
    return z.encode(tradingAssetTypeListSchema, await this.service.types(query.country));
  }

  @Get('panels')
  async panels(
    @Query(new ZodPipe(tradingPanelsQuerySchema))
    query: z.output<typeof tradingPanelsQuerySchema>,
  ) {
    return z.encode(
      tradingPanelListSchema,
      await this.service.panels(query.country, query.type),
    );
  }

  @Get('assets')
  async assets(
    @Query(new ZodPipe(tradingAssetsQuerySchema))
    query: z.output<typeof tradingAssetsQuerySchema>,
  ) {
    return z.encode(tradingAssetListSchema, await this.service.assets(query));
  }

  @Get('asset/:symbol')
  async asset(
    @Param('symbol', new ZodPipe(symbolSchema)) symbol: string,
    @Query(new ZodPipe(tradingAssetQuerySchema))
    query: z.output<typeof tradingAssetQuerySchema>,
  ) {
    return z.encode(
      tradingAssetDetailSchema,
      await this.service.asset(symbol, query.market),
    );
  }

  @Get('quote/:symbol')
  async quote(
    @Param('symbol', new ZodPipe(symbolSchema)) symbol: string,
    @Query(new ZodPipe(tradingQuoteQuerySchema))
    query: z.output<typeof tradingQuoteQuerySchema>,
  ) {
    return z.encode(
      tradingQuoteSchema,
      await this.service.quote(symbol, query.market, query.term),
    );
  }

  @Post('estimate')
  @HttpCode(200)
  async estimate(
    @Body(new ZodPipe(tradingOrderInputSchema))
    body: z.output<typeof tradingOrderInputSchema>,
  ) {
    return z.encode(tradingEstimateSchema, await this.service.estimate(body));
  }

  @Post('orders')
  @HttpCode(200)
  async place(
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodPipe(tradingOrderInputSchema))
    body: z.output<typeof tradingOrderInputSchema>,
  ) {
    return z.encode(
      tradingOrderResultSchema,
      await this.service.place(body, key),
    );
  }

  @Get('orders/:id')
  async status(
    @Param('id', new ZodPipe(ORDER_ID)) id: string,
    @Query(new ZodPipe(tradingOrderStatusQuerySchema))
    query: z.output<typeof tradingOrderStatusQuerySchema>,
  ) {
    return z.encode(
      tradingOrderStatusSchema,
      await this.service.status(id, query.days),
    );
  }

  @Delete('orders/:id')
  @HttpCode(200)
  async cancel(@Param('id', new ZodPipe(ORDER_ID)) id: string) {
    return z.encode(tradingCancelSchema, await this.service.cancel(id));
  }
}
