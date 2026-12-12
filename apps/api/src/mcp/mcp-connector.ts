export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
}

export interface McpCallResult {
  content: string;
  isError: boolean;
}

/** The remote MCP server, seen from the client side. */
export interface McpConnector {
  listTools(): Promise<McpTool[]>;
  callTool(
    name: string,
    input: Record<string, unknown>,
  ): Promise<McpCallResult>;
  close(): Promise<void>;
}
