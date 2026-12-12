import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  DEFAULT_MARKET,
  marketInstrumentsSchema,
  marketSearchQuerySchema,
  marketSearchSchema,
  quoteSchema,
  symbolSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { ApiException } from '../common/api-exception.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MarketService } from './market.service.js';

@Controller('market')
export class MarketController {
  constructor(private readonly market: MarketService) {}

  @Get('quote/:symbol')
  async quote(@Param('symbol', new ZodPipe(symbolSchema)) symbol: string) {
    const quote = await this.market
      .quote(symbol, DEFAULT_MARKET)
      .catch(() => {
        throw new ApiException(502, 'QUOTE_UNAVAILABLE', 'No quote right now');
      });
    if (!quote) {
      throw new ApiException(404, 'SYMBOL_NOT_FOUND', 'Unknown symbol');
    }
    return z.encode(quoteSchema, quote);
  }

  /** Every instrument, for the picker to filter; cached by the provider. */
  @Get('instruments')
  async instruments() {
    const items = await this.market.list().catch(() => {
      throw new ApiException(502, 'INSTRUMENTS_UNAVAILABLE', 'No instrument list right now');
    });
    return z.encode(marketInstrumentsSchema, { items });
  }

  @Get('search')
  async search(
    @Query(new ZodPipe(marketSearchQuerySchema))
    { q }: z.output<typeof marketSearchQuerySchema>,
  ) {
    return z.encode(marketSearchSchema, { items: await this.market.search(q) });
  }
}
