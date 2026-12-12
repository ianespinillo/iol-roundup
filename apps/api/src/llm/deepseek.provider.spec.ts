import { testEnv } from '../../test/env.js';
import { DEFAULT_DEEPSEEK_MODEL, loadConfig } from '../config/config.js';
import { DeepSeekProvider } from './deepseek.provider.js';
import { createLlmProvider } from './llm.module.js';
import type { LlmEvent } from './llm-provider.js';

const line = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

function sse(chunks: string[]): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
    { status: 200 },
  );
}

async function collect(events: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const found: LlmEvent[] = [];
  for await (const event of events) found.push(event);
  return found;
}

const tool = {
  name: 'get_quote',
  description: 'A quote',
  inputSchema: { type: 'object' as const, properties: { symbol: { type: 'string' } } },
};

function stubDeepSeek(chunks: string[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (input: URL | RequestInfo, init: RequestInit = {}) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url, init });
    return sse(chunks);
  }) as typeof fetch;
  return { calls, fetcher };
}

describe('DeepSeek provider', () => {
  it('streams text and ends at the stop reason', async () => {
    const { fetcher } = stubDeepSeek([
      line({ choices: [{ delta: { content: 'Hola' } }] }),
      line({ choices: [{ delta: { content: '!' }, finish_reason: 'stop' }] }),
      'data: [DONE]\n\n',
    ]);
    const provider = new DeepSeekProvider({
      apiKey: 'test-only-key',
      model: DEFAULT_DEEPSEEK_MODEL,
      fetcher,
    });

    const events = await collect(
      provider.streamChat({ system: 's', messages: [], tools: [] }),
    );

    expect(events).toMatchObject([
      { type: 'text', delta: 'Hola' },
      { type: 'text', delta: '!' },
      { type: 'end', stop: 'end', toolCalls: [] },
    ]);
  });

  it('assembles a fragmented tool call', async () => {
    const { fetcher } = stubDeepSeek([
      line({
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_1',
                  function: { name: 'get_quote', arguments: '{"sym' },
                },
              ],
            },
          },
        ],
      }),
      line({
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: 'bol":"GGAL"}' } }],
            },
          },
        ],
      }),
      line({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] }),
      'data: [DONE]\n\n',
    ]);
    const provider = new DeepSeekProvider({
      apiKey: 'test-only-key',
      model: DEFAULT_DEEPSEEK_MODEL,
      fetcher,
    });

    const events = await collect(
      provider.streamChat({ system: 's', messages: [], tools: [tool] }),
    );
    const end = events.at(-1);

    expect(end).toMatchObject({
      type: 'end',
      stop: 'tool_use',
      toolCalls: [{ id: 'call_1', name: 'get_quote', input: { symbol: 'GGAL' } }],
    });
    expect((end as { raw: { tool_calls: unknown[] } }).raw.tool_calls).toHaveLength(1);
  });

  it('sends the OpenAI-compatible body and replays tool turns', async () => {
    const { calls, fetcher } = stubDeepSeek([
      line({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }),
      'data: [DONE]\n\n',
    ]);
    const provider = new DeepSeekProvider({
      apiKey: 'test-only-key',
      model: 'deepseek-flash',
      fetcher,
    });

    await collect(
      provider.streamChat({
        system: 'sos',
        tools: [tool],
        messages: [
          { role: 'user', content: 'hola' },
          {
            role: 'assistant',
            content: '',
            raw: {
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'get_quote', arguments: '{}' },
                },
              ],
            },
          },
          {
            role: 'tool',
            results: [{ id: 'call_1', content: 'ok', isError: false }],
          },
        ],
      }),
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.deepseek.com/chat/completions');
    const body = JSON.parse(calls[0]!.init.body as string) as {
      model: string;
      messages: Record<string, unknown>[];
      tools: unknown[];
      stream: boolean;
    };
    expect(body).toMatchObject({ model: 'deepseek-flash', stream: true });
    expect(body.messages[0]).toEqual({ role: 'system', content: 'sos' });
    expect(body.messages[1]).toEqual({ role: 'user', content: 'hola' });
    expect(body.messages[2]).toMatchObject({ role: 'assistant' });
    expect(body.messages[2]!.tool_calls).toHaveLength(1);
    expect(body.messages[3]).toMatchObject({
      role: 'tool',
      tool_call_id: 'call_1',
    });
    expect(body.tools).toHaveLength(1);
  });

  it('fails when DeepSeek answers an error', async () => {
    const provider = new DeepSeekProvider({
      apiKey: 'test-only-key',
      model: 'deepseek-flash',
      fetcher: (async () => new Response('no', { status: 500 })) as typeof fetch,
    });

    await expect(
      collect(provider.streamChat({ system: 's', messages: [], tools: [] })),
    ).rejects.toThrow(/500/);
  });

  it('uses the DeepSeek default model and provider from the config', () => {
    const env = {
      ...testEnv,
      LLM_API_KEY: 'test-only-not-a-real-key',
      LLM_PROVIDER: 'deepseek',
    };

    expect(loadConfig(env).llm).toMatchObject({
      provider: 'deepseek',
      model: DEFAULT_DEEPSEEK_MODEL,
    });
    expect(
      loadConfig({ ...env, LLM_MODEL: 'deepseek-reasoner' }).llm?.model,
    ).toBe('deepseek-reasoner');
    expect(createLlmProvider(loadConfig(env))).toBeInstanceOf(DeepSeekProvider);
  });
});
