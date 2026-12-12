import type {
  LlmEvent,
  LlmMessage,
  LlmProvider,
  LlmRequest,
  LlmStop,
  ToolCall,
  ToolDefinition,
} from './llm-provider.js';

/** DeepSeek exposes an OpenAI-compatible chat completions API. */
export const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';

export interface DeepSeekOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetcher?: typeof fetch;
}

interface DeltaToolCall {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

interface DeepSeekChunk {
  choices?: {
    delta?: { content?: string | null; tool_calls?: DeltaToolCall[] } | null;
    finish_reason?: string | null;
  }[];
}

interface PendingCall {
  index: number;
  id: string;
  name: string;
  arguments: string;
}

type ChatMessage = Record<string, unknown>;

function toMessages(system: string, messages: LlmMessage[]): ChatMessage[] {
  const output: ChatMessage[] = [{ role: 'system', content: system }];
  for (const message of messages) {
    if (message.role === 'user') {
      output.push({ role: 'user', content: message.content });
      continue;
    }
    if (message.role === 'assistant') {
      const raw = message.raw as { tool_calls?: unknown[] } | undefined;
      output.push({
        role: 'assistant',
        content: message.content || null,
        ...(raw?.tool_calls ? { tool_calls: raw.tool_calls } : {}),
      });
      continue;
    }
    // OpenAI wants one tool message per result, not one grouped message.
    for (const result of message.results) {
      output.push({
        role: 'tool',
        tool_call_id: result.id,
        content: result.content,
      });
    }
  }
  return output;
}

const toTools = (tools: ToolDefinition[]) =>
  tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  }));

function parseArguments(value: string): unknown {
  if (value.trim() === '') return {};
  return JSON.parse(value) as unknown;
}

function stopOf(reason: string | null, hasCalls: boolean): LlmStop {
  if (hasCalls || reason === 'tool_calls') return 'tool_use';
  if (reason === 'length') return 'max_tokens';
  if (reason === 'content_filter') return 'refusal';
  return 'end';
}

/** Streams text and tool calls from DeepSeek over SSE. */
export class DeepSeekProvider implements LlmProvider {
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;

  constructor(private readonly options: DeepSeekOptions) {
    this.baseUrl = options.baseUrl ?? DEEPSEEK_BASE_URL;
    this.fetcher = options.fetcher ?? fetch;
  }

  async *streamChat({
    system,
    messages,
    tools,
    signal,
  }: LlmRequest): AsyncIterable<LlmEvent> {
    const response = await this.fetcher(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.options.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: this.options.model,
        messages: toMessages(system, messages),
        tools: toTools(tools),
        tool_choice: 'auto',
        stream: true,
      }),
      signal,
    });
    if (!response.ok) {
      throw new Error(`DeepSeek answered HTTP ${response.status}`);
    }
    if (!response.body) throw new Error('DeepSeek returned no stream');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const calls = new Map<number, PendingCall>();
    let buffer = '';
    let text = '';
    let finish: string | null = null;
    let closed = false;

    while (!closed) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') {
          closed = true;
          break;
        }
        let parsed: DeepSeekChunk;
        try {
          parsed = JSON.parse(data) as DeepSeekChunk;
        } catch {
          continue;
        }
        const choice = parsed.choices?.[0];
        if (!choice) continue;
        if (choice.finish_reason) finish = choice.finish_reason;
        const delta = choice.delta?.content;
        if (delta) {
          text += delta;
          yield { type: 'text', delta };
        }
        const fragments = choice.delta?.tool_calls ?? [];
        fragments.forEach((fragment, position) => {
          const index = fragment.index ?? position;
          const current =
            calls.get(index) ??
            ({ index, id: '', name: '', arguments: '' } satisfies PendingCall);
          if (fragment.id) current.id = fragment.id;
          if (fragment.function?.name) current.name += fragment.function.name;
          if (fragment.function?.arguments) {
            current.arguments += fragment.function.arguments;
          }
          calls.set(index, current);
        });
      }
    }

    const ordered = [...calls.values()].filter((call) => call.name);
    const toolCalls: ToolCall[] = ordered.map((call) => ({
      id: call.id || `call_${call.index}`,
      name: call.name,
      input: parseArguments(call.arguments),
    }));
    const raw = {
      role: 'assistant',
      content: text || null,
      ...(ordered.length > 0
        ? {
            tool_calls: ordered.map((call) => ({
              id: call.id || `call_${call.index}`,
              type: 'function',
              function: { name: call.name, arguments: call.arguments },
            })),
          }
        : {}),
    };
    yield {
      type: 'end',
      stop: stopOf(finish, ordered.length > 0),
      toolCalls,
      raw,
    };
  }
}
