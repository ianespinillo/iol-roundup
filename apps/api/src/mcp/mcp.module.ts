import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { HttpMcpConnector } from './http-mcp.connector.js';
import { DbMcpAudit, MCP_AUDIT } from './mcp-audit.js';
import { MCP_ALLOWED_TOOLS, MCP_CONNECTOR, McpService } from './mcp.service.js';

@Module({
  providers: [
    {
      provide: MCP_CONNECTOR,
      inject: [APP_CONFIG],
      useFactory: ({ mcp }: AppConfig) =>
        mcp ? new HttpMcpConnector(mcp.url, mcp.token) : null,
    },
    {
      provide: MCP_ALLOWED_TOOLS,
      inject: [APP_CONFIG],
      useFactory: ({ mcp }: AppConfig) => new Set(mcp?.allowedTools ?? []),
    },
    { provide: MCP_AUDIT, useClass: DbMcpAudit },
    McpService,
  ],
  exports: [McpService],
})
export class McpModule {}
