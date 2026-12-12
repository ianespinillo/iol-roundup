import { loadConfig } from '../config/config.js';
import { testEnv } from '../../test/env.js';
import { AnthropicProvider, type StreamingClient } from './anthropic.provider.js';
import { createLlmProvider } from './llm.module.js';
import type { LlmEvent } from './llm-provider.js';

/** Stands in for the SDK client: no network. */
function fakeClient(stopReason: string, content: unknown[]) {
  const requests: Record<string, unknown>[] = [];
  const client = {
    beta: {
      messages: {
        stream: (params: Record<string, unknown>) => {
          requests.push(params);
          return {
            async *[Symbol.asyncIterator]() {
              yield {
                type: 'content_block_delta',
                delta: { type: 'text_delta', text: 'Hola' },
              };
            },
            finalMessage: async () => ({ stop_reason: stopReason, content }),
            abort: () => {},
          };
        },
      },
    },
  } as unknown as StreamingClient;
  return { client, requests };
}

async function collect(events: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const found: LlmEvent[] = [];
  for await (const event of events) found.push(event);
  return found;
}

const tool = {
  name: 'get_user_strategy',
  description: 'd',
  inputSchema: { type: 'object' as const, properties: {} },
};

describe('AnthropicProvider', () => {
  it('streams text and reports the tool calls of the turn', async () => {
    const content = [
      { type: 'tool_use', id: 't1', name: tool.name, input: {} },
    ];
    const { client, requests } = fakeClient('tool_use', content);
    const provider = new AnthropicProvider(client, 'claude-opus-5-5');

    const events = await collect(
      provider.streamChat({
        system: 's',
        tools: [tool],
        messages: [
          { role: 'user', content: 'hola' },
          { role: 'assistant', content: '', raw: content },
          {
            role: 'tool',
            results: [{ id: 't0', content: 'ok', isError: false }],
          },
        ],
      }),
    );

    expect(events).toEqual([
      { type: 'text', delta: 'Hola' },
      {
        type: 'end',
        stop: 'tool_use',
        toolCalls: [{ id: 't1', name: tool.name, input: {} }],
        raw: content,
      },
    ]);
    expect(requests[0]).toMatchObject({
      model: 'claude-opus-5-5',
      system: 's',
      fallbacks: 'default',
      messages: [
        { role: 'user', content: 'hola' },
        { role: 'assistant', content },
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 't0',
              content: 'ok',
              is_error: false,
            },
          ],
        },
      ],
      tools: [{ name: tool.name, input_schema: tool.inputSchema }],
    });
  });

  it.each([
    ['end_turn', 'end'],
    ['refusal', 'refusal'],
    ['max_tokens', 'max_tokens'],
  ])('maps %s and offers no tool calls', async (stopReason, stop) => {
    const { client } = fakeClient(stopReason, [
      { type: 'tool_use', id: 't1', name: tool.name, input: {} },
    ]);
    const provider = new AnthropicProvider(client, 'claude-opus-5-5');

    const events = await collect(
      provider.streamChat({ system: 's', tools: [], messages: [] }),
    );

    expect(events.at(-1)).toMatchObject({ stop, toolCalls: [] });
  });

  it('sends no model-specific options to another model', async () => {
    const { client, requests } = fakeClient('end_turn', []);

    await collect(
      new AnthropicProvider(client, 'claude-haiku-4-5').streamChat({
        system: 's',
        tools: [],
        messages: [],
      }),
    );

    expect(requests[0]).not.toHaveProperty('fallbacks');
    expect(requests[0]).not.toHaveProperty('output_config');
  });
});

describe('LLM configuration', () => {
  it('has no provider without a key', () => {
    const config = loadConfig({ ...testEnv, LLM_API_KEY: '' });

    expect(config.llm).toBeUndefined();
    expect(createLlmProvider(config)).toBeNull();
  });

  it('defaults the Anthropic model and lets LLM_MODEL override it', () => {
    const env = {
      ...testEnv,
      LLM_API_KEY: 'test-only-not-a-real-key',
      LLM_PROVIDER: 'anthropic',
    };

    expect(loadConfig(env).llm?.model).toBe('claude-opus-5-5');
    expect(loadConfig({ ...env, LLM_MODEL: 'other' }).llm?.model).toBe('other');
  });

  it('keeps MCP off without a token', () => {
    expect(loadConfig(testEnv).mcp).toBeUndefined();
    expect(
      loadConfig({
        ...testEnv,
        IOL_MCP_TOKEN: 'test-only-token',
        IOL_MCP_ALLOWED_TOOLS: 'get_quote, get_news',
      }).mcp,
    ).toMatchObject({ allowedTools: ['get_quote', 'get_news'] });
  });
});
