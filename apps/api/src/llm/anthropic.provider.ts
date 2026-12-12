import type Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_LLM_MODEL } from '../config/config.js';
import type {
  LlmEvent,
  LlmMessage,
  LlmProvider,
  LlmRequest,
  LlmStop,
} from './llm-provider.js';

export type StreamingClient = Pick<Anthropic, 'beta'>;

type MessageParam = Anthropic.Beta.BetaMessageParam;

function toParam(message: LlmMessage): MessageParam {
  if (message.role === 'user') return message;
  if (message.role === 'assistant') {
    return {
      role: 'assistant',
      content:
        (message.raw as MessageParam['content'] | undefined) ??
        message.content,
    };
  }
  return {
    role: 'user',
    content: message.results.map((result) => ({
      type: 'tool_result',
      tool_use_id: result.id,
      content: result.content,
      is_error: result.isError,
    })),
  };
}

function toStop(reason: string | null): LlmStop {
  if (reason === 'tool_use' || reason === 'refusal') return reason;
  if (reason === 'max_tokens' || reason === 'model_context_window_exceeded') {
    return 'max_tokens';
  }
  return 'end';
}

export class AnthropicProvider implements LlmProvider {
  constructor(
    private readonly client: StreamingClient,
    private readonly model: string,
  ) {}

  async *streamChat({
    system,
    messages,
    tools,
    signal,
  }: LlmRequest): AsyncIterable<LlmEvent> {
    const stream = this.client.beta.messages.stream(
      {
        model: this.model,
        max_tokens: 16_000,
        system,
        messages: messages.map(toParam),
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.inputSchema,
        })),
        // Options another `LLM_MODEL` may not accept. The fallback re-runs a
        // declined request on the model Anthropic recommends for it.
        ...(this.model === DEFAULT_LLM_MODEL
          ? {
              betas: ['server-side-fallback-2026-07-01'],
              fallbacks: 'default' as const,
              output_config: { effort: 'medium' as const },
            }
          : {}),
      },
      { signal },
    );
    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield { type: 'text', delta: event.delta.text };
      }
    }
    const message = await stream.finalMessage();
    const stop = toStop(message.stop_reason);
    yield {
      type: 'end',
      stop,
      // A cut off or declined turn may hold incomplete calls: never run them.
      toolCalls:
        stop === 'tool_use'
          ? message.content.flatMap((block) =>
              block.type === 'tool_use'
                ? [{ id: block.id, name: block.name, input: block.input }]
                : [],
            )
          : [],
      raw: message.content,
    };
  }
}
