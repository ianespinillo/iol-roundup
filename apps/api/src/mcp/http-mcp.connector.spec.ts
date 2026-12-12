import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { HttpMcpConnector } from './http-mcp.connector.js';

/* Against a server on the loopback interface; nothing leaves the machine. */
describe('HttpMcpConnector', () => {
  let server: Server;
  let url: string;
  let seen: { path: string; authorization?: string }[];
  let reject: boolean;

  beforeAll(async () => {
    server = createServer((request, response) => {
      seen.push({
        path: request.url!,
        authorization: request.headers.authorization,
      });
      if (reject) {
        response.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end();
        return;
      }
      const mcp = new McpServer({ name: 'local', version: '1' });
      mcp.registerTool(
        'get_quote',
        { description: 'q', annotations: { readOnlyHint: true } },
        async () => ({ content: [{ type: 'text', text: '100' }] }),
      );
      // Stateless: one server per request.
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      void mcp
        .connect(transport)
        .then(() => transport.handleRequest(request, response));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  beforeEach(() => {
    seen = [];
    reject = false;
  });

  it('lists and calls tools with the supplied token', async () => {
    const connector = new HttpMcpConnector(url, 'test-only-token');

    const tools = await connector.listTools();
    const result = await connector.callTool('get_quote', {});
    await connector.close();

    expect(tools).toMatchObject([
      { name: 'get_quote', annotations: { readOnlyHint: true } },
    ]);
    expect(result).toEqual({ content: '100', isError: false });
    expect(new Set(seen.map((r) => r.authorization))).toEqual(
      new Set(['Bearer test-only-token']),
    );
  });

  it('fails on a rejected token without starting OAuth', async () => {
    reject = true;
    const connector = new HttpMcpConnector(url, 'test-only-token');

    await expect(connector.listTools()).rejects.toThrow();

    expect(seen.map((r) => r.path)).toEqual(['/mcp']);
  });
});
