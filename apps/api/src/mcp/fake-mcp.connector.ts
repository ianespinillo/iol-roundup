import type {
  McpCallResult,
  McpConnector,
  McpTool,
} from './mcp-connector.js';

/** In-memory MCP server for tests: no network. */
export class FakeMcpConnector implements McpConnector {
  readonly calls: { name: string; input: Record<string, unknown> }[] = [];
  failure?: Error;

  constructor(private readonly names: string[]) {}

  async listTools(): Promise<McpTool[]> {
    if (this.failure) throw this.failure;
    return this.names.map((name) => ({
      name,
      description: `Fake ${name}`,
      inputSchema: { type: 'object', properties: {} },
    }));
  }

  async callTool(
    name: string,
    input: Record<string, unknown>,
  ): Promise<McpCallResult> {
    this.calls.push({ name, input });
    if (this.failure) throw this.failure;
    return { content: `result of ${name}`, isError: false };
  }

  async close(): Promise<void> {}
}
