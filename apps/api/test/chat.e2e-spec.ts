import type { INestApplication } from '@nestjs/common';
import {
  chatMessageListSchema,
  chatSessionListSchema,
  chatStreamEventSchema,
  type ChatStreamEvent,
} from '@iol-roundup/shared';
import { FakeLlmProvider, type FakeTurn } from '../src/llm/fake-llm.provider.js';
import { LLM, type ToolResult } from '../src/llm/llm-provider.js';
import { FakeMcpConnector } from '../src/mcp/fake-mcp.connector.js';
import { MCP_ALLOWED_TOOLS, MCP_CONNECTOR } from '../src/mcp/mcp.service.js';
import { mcpToolCalls, positions } from '../src/db/schema.js';
import {
  bearer,
  createTestApp,
  database,
  http,
  resetDatabase,
} from './support/app.js';
import { registerUser } from './support/fixtures.js';
import { routeBody } from './support/routes.js';

const proposal = (leaves: [string, number][] = [['SPY', 100]]) => {
  const { name, graph, residual } = routeBody(leaves);
  return { name, graph, residual };
};

const call = (name: string, input: unknown, id = name): FakeTurn => ({
  toolCalls: [{ id, name, input }],
});

describe('chat', () => {
  let app: INestApplication;
  let token: string;
  let other: string;
  let userId: string;
  let otherId: string;
  const llm = new FakeLlmProvider();
  const mcp = new FakeMcpConnector(['get_quote', 'get_portfolio']);

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder
        .overrideProvider(LLM)
        .useValue(llm)
        .overrideProvider(MCP_CONNECTOR)
        .useValue(mcp)
        .overrideProvider(MCP_ALLOWED_TOOLS)
        .useValue(new Set(['get_quote', 'get_portfolio'])),
    );
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    llm.reset();
    mcp.calls.length = 0;
    ({ token, userId } = await registerUser(app));
    ({ token: other, userId: otherId } = await registerUser(app));
  });

  const newSession = async (as = token): Promise<string> =>
    (await http(app).post('/chat/sessions').set(bearer(as)).expect(201)).body.id;

  const send = (sessionId: string, content = 'hola', as = token) =>
    http(app)
      .post(`/chat/sessions/${sessionId}/messages`)
      .set(bearer(as))
      .send({ content });

  /** Sends and reads the whole stream, validating each event. */
  async function stream(sessionId: string, content?: string) {
    const response = await send(sessionId, content).expect(200);
    expect(response.headers['content-type']).toMatch(/text\/event-stream/);
    return response.text
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => chatStreamEventSchema.parse(JSON.parse(chunk.slice(6))));
  }

  const messages = async (sessionId: string) =>
    chatMessageListSchema.parse(
      (
        await http(app)
          .get(`/chat/sessions/${sessionId}/messages`)
          .set(bearer(token))
          .expect(200)
      ).body,
    ).items;

  const proposals = (events: ChatStreamEvent[]) =>
    events.flatMap((e) => (e.type === 'route_proposal' ? [e.proposal] : []));

  /** What the model was told after its n-th turn. */
  const toolResult = (turn: number): ToolResult => {
    const last = llm.requests[turn]!.messages.at(-1)!;
    if (last.role !== 'tool') throw new Error('no tool result');
    return last.results[0]!;
  };

  it('lists only the sessions of the caller', async () => {
    const mine = await newSession();
    await newSession(other);

    const { body } = await http(app)
      .get('/chat/sessions')
      .set(bearer(token))
      .expect(200);

    expect(chatSessionListSchema.parse(body).items.map((s) => s.id)).toEqual([
      mine,
    ]);
  });

  it('requires authentication', async () => {
    await http(app).post('/chat/sessions').expect(401);
  });

  it("hides another user's session", async () => {
    const mine = await newSession();
    llm.script({ text: ['no'] });

    await send(mine, 'hola', other).expect(404);
    await http(app)
      .get(`/chat/sessions/${mine}/messages`)
      .set(bearer(other))
      .expect(404);

    expect(llm.requests).toEqual([]);
    expect(await messages(mine)).toEqual([]);
  });

  it('streams text and stores both messages', async () => {
    const session = await newSession();
    llm.script({ text: ['Ho', 'la'] });

    const events = await stream(session, 'buen día');
    const stored = await messages(session);

    expect(events).toEqual([
      { type: 'text', delta: 'Ho' },
      { type: 'text', delta: 'la' },
      { type: 'done', messageId: stored[1]!.id },
    ]);
    expect(stored.map((m) => [m.role, m.content])).toEqual([
      ['user', 'buen día'],
      ['assistant', 'Hola'],
    ]);
  });

  it('sends the history, the system prompt and no order tool', async () => {
    const session = await newSession();
    llm.script({ text: ['uno'] }, { text: ['dos'] });

    await stream(session, 'a');
    await stream(session, 'b');

    const request = llm.requests[1]!;
    expect(request.system).toMatch(/not financial advice/i);
    expect(request.messages).toMatchObject([
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'uno' },
      { role: 'user', content: 'b' },
    ]);
    expect(request.tools.map((tool) => tool.name).sort()).toEqual([
      'get_quote',
      'get_user_portfolio',
      'get_user_strategy',
      'propose_route',
      'set_route_residual',
      'update_route_node',
    ]);
  });

  it('emits events in order around a route proposal', async () => {
    const session = await newSession();
    llm.script(
      { text: ['Armo.'], ...call('propose_route', proposal()) },
      { text: ['Listo.'] },
    );

    const events = await stream(session, 'sí, armala');
    const stored = await messages(session);

    expect(events.map((e) => e.type)).toEqual([
      'text',
      'tool_call',
      'route_proposal',
      'tool_result',
      'tool_call',
      'text',
      'text',
      'done',
    ]);
    expect(events[1]).toMatchObject({ name: 'propose_route', status: 'started' });
    expect(events[3]).toMatchObject({ name: 'propose_route', ok: true });
    expect(events[4]).toMatchObject({ status: 'completed' });
    expect(stored[1]).toMatchObject({
      content: 'Armo.\n\nListo.',
      routeProposal: proposal(),
    });
  });

  it("does not touch a route without the user's permission", async () => {
    const session = await newSession();
    llm.script(
      call('propose_route', proposal()),
      { text: ['¿Querés que arme esa ruta?'] },
    );

    const events = await stream(session, 'quiero una ruta conservadora');

    expect(proposals(events)).toEqual([]);
    expect(toolResult(1)).toMatchObject({ isError: true });
    expect(toolResult(1).content).toMatch(/permission/i);
    expect((await messages(session))[1]!.content).toContain('¿Querés');
  });

  it('asks and then saves the route after the user confirms', async () => {
    const session = await newSession();
    llm.script(
      { text: ['¿Querés que arme una ruta conservadora con SPY?'] },
      call('propose_route', { ...proposal(), save: true }),
      { text: ['Guardada.'] },
    );

    await stream(session, 'quiero una ruta conservadora');
    const events = await stream(session, 'sí');

    expect(proposals(events)).toHaveLength(1);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'route_saved' }),
    );
    const routes = await http(app)
      .get('/routes')
      .set(bearer(token))
      .expect(200);
    expect(routes.body.items).toHaveLength(1);
    expect(routes.body.items[0]).toMatchObject({
      name: proposal().name,
      status: 'SAVED',
    });
  });

  it('returns validation errors to the model so it corrects the route', async () => {
    const session = await newSession();
    llm.script(
      call('propose_route', proposal([['SPY', 60]]), 'bad'),
      call('propose_route', proposal([['NOPE', 100]]), 'unknown'),
      call('propose_route', { ...proposal(), residual: undefined }, 'missing'),
      call('propose_route', proposal(), 'good'),
      { text: ['ok'] },
    );

    const events = await stream(session, 'sí, armala');

    expect(toolResult(1)).toMatchObject({ isError: true });
    expect(toolResult(1).content).toMatch(/add up to 60/);
    expect(toolResult(2).content).toMatch(/unknown symbol NOPE/);
    expect(toolResult(3).content).toMatch(/residual/);
    expect(toolResult(4).isError).toBe(false);
    expect(proposals(events)).toEqual([proposal()]);
    expect(
      events.flatMap((e) => (e.type === 'tool_result' ? [e.ok] : [])),
    ).toEqual([false, false, false, true]);
  });

  it('edits the draft of the conversation', async () => {
    const session = await newSession();
    llm.script(
      call(
        'propose_route',
        proposal([
          ['SPY', 60],
          ['AAPL', 40],
        ]),
      ),
      { text: ['ok'] },
      call('update_route_node', {
        updates: [
          { nodeId: 'n1', percent: 70 },
          { nodeId: 'n2', percent: 30 },
        ],
      }),
      call('set_route_residual', {
        residual: { mode: 'TARGET', symbol: 'SPY', market: 'bCBA' },
      }),
      { text: ['ok'] },
    );

    await stream(session, 'sí, armala');
    const events = await stream(session, 'sí, cambiá');

    expect(proposals(events).at(-1)).toMatchObject({
      residual: { mode: 'TARGET', symbol: 'SPY' },
      graph: {
        nodes: [
          { id: 'root' },
          { id: 'n1', percent: 70 },
          { id: 'n2', percent: 30 },
        ],
      },
    });
  });

  it('refuses an edit that breaks the tree or names an unknown node', async () => {
    const session = await newSession();
    llm.script(
      call('set_route_residual', { residual: { mode: 'NEXT_TRANSACTION' } }),
      call('propose_route', proposal()),
      call('update_route_node', { updates: [{ nodeId: 'n1', percent: 10 }] }),
      call('update_route_node', { updates: [{ nodeId: 'zz', percent: 10 }] }),
      { text: ['ok'] },
    );

    const events = await stream(session, 'sí, armala');

    expect(toolResult(1).content).toMatch(/no route draft/i);
    expect(toolResult(3).content).toMatch(/add up to 10/);
    expect(toolResult(4).content).toMatch(/zz/);
    expect(proposals(events)).toHaveLength(1);
  });

  it("edits the caller's saved route, never another user's", async () => {
    const create = async (as: string) =>
      (
        await http(app)
          .post('/routes')
          .set(bearer(as))
          .send(routeBody())
          .expect(201)
      ).body.id as string;
    const mine = await create(token);
    const theirs = await create(other);
    const residual = { mode: 'TARGET', symbol: 'QQQ', market: 'bCBA' };
    const session = await newSession();
    llm.script(
      call('set_route_residual', { routeId: theirs, residual }),
      call('set_route_residual', { routeId: mine, residual }),
      { text: ['ok'] },
    );

    const events = await stream(session, 'sí, cambiá');

    expect(toolResult(1)).toMatchObject({ isError: true });
    expect(toolResult(1).content).toMatch(/not found/i);
    expect(proposals(events)).toMatchObject([{ routeId: mine, residual }]);
    const saved = await http(app)
      .get(`/routes/${mine}`)
      .set(bearer(token))
      .expect(200);
    expect(saved.body.version).toBe(1);
    expect(saved.body.residual).toEqual({ mode: 'NEXT_TRANSACTION' });
  });

  it('reads only the portfolio and strategy of the caller', async () => {
    const position = { market: 'bCBA', quantity: 1, costBasisCents: 100n };
    await database(app)
      .insert(positions)
      .values([
        { ...position, userId, symbol: 'SPY' },
        { ...position, userId: otherId, symbol: 'AAPL' },
      ]);
    const session = await newSession();
    llm.script(
      call('get_user_portfolio', { userId: otherId }),
      call('get_user_strategy', {}),
      { text: ['ok'] },
    );

    await stream(session);

    expect(toolResult(1).content).toContain('SPY');
    expect(toolResult(1).content).not.toContain('AAPL');
    expect(toolResult(2).content).toContain('CENTENA');
  });

  it('calls allowed MCP tools, denies the rest and audits both', async () => {
    const session = await newSession();
    llm.script(
      call('get_quote', { symbol: 'SPY' }),
      call('get_portfolio', {}),
      { text: ['ok'] },
    );

    await stream(session);

    expect(mcp.calls.map((c) => c.name)).toEqual(['get_quote']);
    expect(toolResult(2).isError).toBe(true);
    const audit = await database(app).select().from(mcpToolCalls);
    expect(audit.map((row) => [row.tool, row.userId, row.sessionId])).toEqual(
      expect.arrayContaining([
        ['get_quote', userId, session],
        ['get_portfolio', userId, session],
      ]),
    );
    expect(audit).toHaveLength(2);
  });

  it('ends with an error event when the provider fails', async () => {
    const session = await newSession();
    llm.script({ text: ['Empiezo'], failure: new Error('secret detail') });

    const events = await stream(session);

    expect(events.map((e) => e.type)).toEqual(['text', 'error']);
    expect(JSON.stringify(events)).not.toContain('secret detail');
    expect((await messages(session))[1]!.content).toBe('Empiezo');
  });

  it('reports a refusal and stops a model that never stops calling tools', async () => {
    const session = await newSession();
    llm.script({ stop: 'refusal' });
    const refused = await stream(session);
    llm.reset();
    llm.script(
      ...Array.from({ length: 20 }, (_, i) =>
        call('get_user_strategy', {}, `c${i}`),
      ),
    );

    const looping = await stream(session, 'otra');

    expect(refused).toMatchObject([{ type: 'error', code: 'LLM_REFUSAL' }]);
    expect(looping.at(-1)).toMatchObject({ code: 'TOOL_LIMIT' });
    expect(llm.requests.length).toBe(8);
  });

  it('rejects an empty message', async () => {
    const session = await newSession();

    await send(session, '   ').expect(400);
  });
});

describe('chat without an LLM key', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });
  afterAll(async () => {
    await app.close();
  });

  it('starts, and answers a typed error', async () => {
    const { token } = await registerUser(app);
    const { body } = await http(app)
      .post('/chat/sessions')
      .set(bearer(token))
      .expect(201);

    const response = await http(app)
      .post(`/chat/sessions/${body.id}/messages`)
      .set(bearer(token))
      .send({ content: 'hola' })
      .expect(503);

    expect(response.body.code).toBe('LLM_NOT_CONFIGURED');
    const stored = await http(app)
      .get(`/chat/sessions/${body.id}/messages`)
      .set(bearer(token))
      .expect(200);
    expect(stored.body.items).toEqual([]);
  });
});
