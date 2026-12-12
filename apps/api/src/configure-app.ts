import type { INestApplication } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from './config/config.js';

/** HTTP setup shared by the server and the tests. */
export function configureApp(app: INestApplication): AppConfig {
  const config = app.get<AppConfig>(APP_CONFIG);
  app.enableCors({ origin: config.webOrigin });
  app.enableShutdownHooks();
  return config;
}
