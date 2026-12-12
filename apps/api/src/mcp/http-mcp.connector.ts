import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {
  McpCallResult,
  McpConnector,
  McpTool,
} from './mcp-connector.js';

const TIMEOUT_MS = 20_000;
const MAX_PAGES = 10;

/**
 * Streamable HTTP client authenticated with the supplied bearer token. There is
 * no `authProvider`, so a rejected token fails instead of starting OAuth.
 */
export class HttpMcpConnector implements McpConnector {
  private client?: Promise<Client>;

  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  async listTools(): Promise<McpTool[]> {
    return this.run(async (client) => {
      const tools: McpTool[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const found = await client.listTools(
          { cursor },
          { timeout: TIMEOUT_MS },
        );
        tools.push(...found.tools);
        cursor = found.nextCursor;
        if (!cursor) break;
      }
      return tools;
    });
  }

  async callTool(
    name: string,
    input: Record<string, unknown>,
  ): Promise<McpCallResult> {
    return this.run(async (client) => {
      const result = await client.callTool(
        { name, arguments: input },
        undefined,
        { timeout: TIMEOUT_MS },
      );
      const blocks = Array.isArray(result.content) ? result.content : [];
      const text = blocks
        .map((block: { type: string; text?: string }) =>
          block.type === 'text' ? (block.text ?? '') : `[${block.type}]`,
        )
        .join('\n');
      return {
        content: text || JSON.stringify(result.structuredContent ?? {}),
        isError: result.isError === true,
      };
    });
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    await (await client?.catch(() => undefined))?.close();
  }

  /** Reconnects on the next use after a failure (expired session, restart). */
  private async run<T>(use: (client: Client) => Promise<T>): Promise<T> {
    this.client ??= this.connect();
    try {
      return await use(await this.client);
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  private async connect(): Promise<Client> {
    const client = new Client({ name: 'iol-roundup', version: '0.0.1' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(this.url), {
        requestInit: { headers: { Authorization: `Bearer ${this.token}` } },
      }),
      { timeout: TIMEOUT_MS },
    );
    return client;
  }
}
