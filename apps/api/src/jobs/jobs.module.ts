import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { JOB_QUEUE } from './job-queue.js';
import { PgBossQueue } from './pg-boss.queue.js';

@Global()
@Module({
  providers: [
    {
      provide: JOB_QUEUE,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new PgBossQueue(config.databaseUrl),
    },
  ],
  exports: [JOB_QUEUE],
})
export class JobsModule {}
