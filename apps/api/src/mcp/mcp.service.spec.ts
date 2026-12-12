import { FakeMcpConnector } from './fake-mcp.connector.js';
import type { McpAuditEntry } from './mcp-audit.js';
import { McpService } from './mcp.service.js';

const context = { userId: 'user-1', sessionId: 'session-1' };

function setup(allowed = ['get_quote']) {
  const entries: McpAuditEntry[] = [];
  const connector = new FakeMcpConnector(['get_quote', 'get_portfolio']);
  const service = new McpService(
    connector,
    new Set(allowed),
    { record: async (entry) => void entries.push(entry) },
  );
  return { service, connector, entries };
}

describe('McpService', () => {
  it('offers only allowed tools', async () => {
    const { service } = setup(['get_quote', 'get_portfolio']);

    const tools = await service.tools();

    expect(tools.map((tool) => tool.name)).toEqual(['get_quote']);
  });

  it('calls an allowed tool and audits it', async () => {
    const { service, entries } = setup();

    const result = await service.call(context, 'get_quote', { symbol: 'SPY' });

    expect(result.isError).toBe(false);
    expect(result.content).toContain('get_quote');
    expect(entries).toMatchObject([
      { ...context, tool: 'get_quote', input: { symbol: 'SPY' }, error: null },
    ]);
  });

  it('never reaches the server for a denied tool, and audits the attempt', async () => {
    const { service, connector, entries } = setup(['get_portfolio']);

    const result = await service.call(context, 'get_portfolio', {});

    expect(result.isError).toBe(true);
    expect(connector.calls).toEqual([]);
    expect(entries).toMatchObject([{ tool: 'get_portfolio' }]);
    expect(entries[0]!.error).toMatch(/not allowed/);
  });

  it('audits a failing call and answers an error', async () => {
    const { service, connector, entries } = setup();
    await service.tools();
    connector.failure = new Error('boom');

    const result = await service.call(context, 'get_quote', {});

    expect(result.isError).toBe(true);
    expect(entries[0]!.error).toBe('boom');
  });

  it('is off without a connector', async () => {
    const service = new McpService(null, new Set(['get_quote']), {
      record: async () => {},
    });

    expect(await service.tools()).toEqual([]);
    expect((await service.call(context, 'get_quote', {})).isError).toBe(true);
  });

  it('offers nothing when the server cannot be listed', async () => {
    const { service, connector } = setup();
    connector.failure = new Error('401');

    expect(await service.tools()).toEqual([]);
  });
});
