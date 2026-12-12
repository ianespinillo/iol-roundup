import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { ChatModule } from './chat/chat.module.js';
import { CardsModule } from './cards/cards.module.js';
import { MarketModule } from './market/market.module.js';
import { MerchantsModule } from './merchants/merchants.module.js';
import { TransactionsModule } from './transactions/transactions.module.js';
import { RoutesModule } from './routes/routes.module.js';
import { StrategiesModule } from './strategies/strategies.module.js';
import { SimulatorModule } from './simulator/simulator.module.js';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import { ConfigModule } from './config/config.module.js';
import { CryptoModule } from './crypto/crypto.module.js';
import { DbModule } from './db/db.module.js';
import { ExecutionModule } from './execution/execution.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { AdminModule } from './admin/admin.module.js';
import { PortfolioModule } from './portfolio/portfolio.module.js';
import { HealthController } from './health/health.controller.js';
import { IolAccountModule } from './iol-account/iol-account.module.js';
import { TradingModule } from './trading/trading.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule,
    CryptoModule,
    DbModule,
    MarketModule,
    JobsModule,
    AuthModule,
    UsersModule,
    CardsModule,
    MerchantsModule,
    TransactionsModule,
    SimulatorModule,
    StrategiesModule,
    RoutesModule,
    ExecutionModule,
    PortfolioModule,
    IolAccountModule,
    TradingModule,
    AdminModule,
    ChatModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule {}
