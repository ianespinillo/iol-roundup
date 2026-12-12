import type {
  LlmEvent,
  LlmProvider,
  LlmRequest,
  LlmStop,
  ToolCall,
} from './llm-provider.js';

export interface FakeTurn {
  text?: string[];
  toolCalls?: ToolCall[];
  stop?: LlmStop;
  /** Thrown after the text. */
  failure?: Error;
}

/** Scripted provider for tests: no network. */
export class FakeLlmProvider implements LlmProvider {
  readonly requests: LlmRequest[] = [];
  private turns: FakeTurn[] = [];

  script(...turns: FakeTurn[]): void {
    this.turns.push(...turns);
  }

  reset(): void {
    this.turns = [];
    this.requests.length = 0;
  }

  async *streamChat(request: LlmRequest): AsyncIterable<LlmEvent> {
    // A copy, so later turns do not change what this one saw.
    this.requests.push({ ...request, messages: [...request.messages] });
    const turn = this.turns.shift();
    if (!turn) throw new Error('the fake LLM has no scripted turn left');
    for (const delta of turn.text ?? []) yield { type: 'text', delta };
    if (turn.failure) throw turn.failure;
    const toolCalls = turn.toolCalls ?? [];
    const stop = turn.stop ?? (toolCalls.length > 0 ? 'tool_use' : 'end');
    yield { type: 'end', stop, toolCalls };
  }
}
