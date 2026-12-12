import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { McpModule } from '../mcp/mcp.module.js';
import { PortfolioModule } from '../portfolio/portfolio.module.js';
import { RoutesModule } from '../routes/routes.module.js';
import { StrategiesModule } from '../strategies/strategies.module.js';
import { ChatTools } from './chat-tools.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [
    LlmModule,
    McpModule,
    PortfolioModule,
    RoutesModule,
    StrategiesModule,
  ],
  controllers: [ChatController],
  providers: [ChatService, ChatTools],
})
export class ChatModule {}
