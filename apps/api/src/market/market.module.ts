import { Global, Logger, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { IolClient } from '../iol/iol-client.js';
import { IolQuoteProvider } from '../iol/iol-quote.provider.js';
import { FixtureQuoteProvider } from './fixture-quote.provider.js';
import { MarketController } from './market.controller.js';
import { MarketService } from './market.service.js';
import { QUOTE_PROVIDER } from './quote-provider.js';

@Global()
@Module({
  controllers: [MarketController],
  providers: [
    {
      provide: QUOTE_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        const provider = config.iol
          ? new IolQuoteProvider(new IolClient(config.iol))
          : new FixtureQuoteProvider();
        new Logger('MarketModule').log(
          config.iol ? 'Quotes from IOL (read only)' : 'Fixture quotes',
        );
        return provider;
      },
    },
    MarketService,
  ],
  exports: [QUOTE_PROVIDER, MarketService],
})
export class MarketModule {}
