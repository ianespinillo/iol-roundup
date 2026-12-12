import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { loadEnvFile } from './config/load-env-file.js';
import { configureApp } from './configure-app.js';

loadEnvFile();
const app = await NestFactory.create(AppModule);
const config = configureApp(app);
await app.listen(config.port);
