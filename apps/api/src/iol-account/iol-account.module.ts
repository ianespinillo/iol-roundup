import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { IolAccountClient } from './iol-account-client.js';
import { IolAccountController } from './iol-account.controller.js';
import { IOL_ACCOUNT_CLIENT, IolAccountService } from './iol-account.service.js';

@Module({
  controllers: [IolAccountController],
  providers: [
    {
      provide: IOL_ACCOUNT_CLIENT,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.iolAccount ? new IolAccountClient(config.iolAccount) : null,
    },
    IolAccountService,
  ],
  exports: [IOL_ACCOUNT_CLIENT, IolAccountService],
})
export class IolAccountModule {}
