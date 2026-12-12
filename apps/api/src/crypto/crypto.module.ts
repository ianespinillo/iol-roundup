import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { DataProtection } from './data-protection.js';

@Global()
@Module({
  providers: [
    {
      provide: DataProtection,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new DataProtection(config.dataEncryptionKey),
    },
  ],
  exports: [DataProtection],
})
export class CryptoModule {}
