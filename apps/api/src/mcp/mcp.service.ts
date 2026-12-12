import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { ToolDefinition } from '../llm/llm-provider.js';
import { isAllowedTool } from './allowlist.js';
import { MCP_AUDIT, type McpAudit } from './mcp-audit.js';
import type { McpCallResult, McpConnector, McpTool } from './mcp-connector.js';

/** `null` when no token is configured. */
export const MCP_CONNECTOR = Symbol('MCP_CONNECTOR');
export const MCP_ALLOWED_TOOLS = Symbol('MCP_ALLOWED_TOOLS');

const LIST_TTL_MS = 5 * 60_000;
/** An unreachable server is not asked again on every message. */
const RETRY_MS = 30_000;
const MAX_RESULT_CHARS = 20_000;

export interface McpContext {
  userId: string;
  sessionId: string;
}

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The only way to the MCP server: allowlist on the way in, audit on the way out. */
@Injectable()
export class McpService implements OnApplicationShutdown {
  private readonly logger = new Logger(McpService.name);
  private listed?: { expiresAt: number; tools: McpTool[] };

  constructor(
    @Inject(MCP_CONNECTOR) private readonly connector: McpConnector | null,
    @Inject(MCP_ALLOWED_TOOLS) private readonly allowed: ReadonlySet<string>,
    @Inject(MCP_AUDIT) private readonly audit: McpAudit,
  ) {}

  /** The allowed tools; none if the server is off or unreachable. */
  async tools(): Promise<ToolDefinition[]> {
    return (await this.allowedTools()).map((tool) => ({
      name: tool.name,
      description: tool.description ?? tool.name,
      inputSchema: { ...tool.inputSchema, type: 'object' },
    }));
  }

  async call(
    context: McpContext,
    name: string,
    input: unknown,
  ): Promise<McpCallResult> {
    const startedAt = Date.now();
    let result: McpCallResult;
    let error: string | null = null;
    try {
      const tools = await this.allowedTools();
      if (!this.connector || !tools.some((tool) => tool.name === name)) {
        error = `tool ${name} is not allowed`;
        result = { content: error, isError: true };
      } else {
        const found = await this.connector.callTool(
          name,
          (input ?? {}) as Record<string, unknown>,
        );
        result = {
          content: found.content.slice(0, MAX_RESULT_CHARS),
          isError: found.isError,
        };
        if (found.isError) error = result.content.slice(0, 500);
      }
    } catch (failure) {
      error = message(failure);
      this.logger.warn(`MCP tool ${name} failed: ${error}`);
      result = { content: `tool ${name} failed`, isError: true };
    }
    await this.audit.record({
      ...context,
      tool: name,
      input: input ?? null,
      output: result.content,
      durationMs: Date.now() - startedAt,
      error,
    });
    return result;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.connector?.close();
  }

  private async allowedTools(): Promise<McpTool[]> {
    if (!this.connector) return [];
    if (!this.listed || this.listed.expiresAt < Date.now()) {
      try {
        const all = await this.connector.listTools();
        const tools = all.filter((tool) => isAllowedTool(tool, this.allowed));
        const denied = all.filter((tool) => !tools.includes(tool));
        if (denied.length > 0) {
          this.logger.log(
            `MCP tools not offered: ${denied.map((t) => t.name).join(', ')}`,
          );
        }
        this.listed = { expiresAt: Date.now() + LIST_TTL_MS, tools };
      } catch (error) {
        this.logger.warn(`MCP tools unavailable: ${message(error)}`);
        this.listed = { expiresAt: Date.now() + RETRY_MS, tools: [] };
      }
    }
    return this.listed.tools;
  }
}
