/** DI token; the value is `null` when no key is configured. */
export const LLM = Symbol('LLM');

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: { type: 'object'; [key: string]: unknown };
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResult {
  id: string;
  content: string;
  isError: boolean;
}

export type LlmMessage =
  | { role: 'user'; content: string }
  /** `raw` is the provider's own content of the turn, replayed unchanged. */
  | { role: 'assistant'; content: string; raw?: unknown }
  | { role: 'tool'; results: ToolResult[] };

export type LlmStop = 'end' | 'tool_use' | 'max_tokens' | 'refusal';

export type LlmEvent =
  | { type: 'text'; delta: string }
  /** Last event of a turn; `toolCalls` is empty unless `stop` is `tool_use`. */
  | { type: 'end'; stop: LlmStop; toolCalls: ToolCall[]; raw?: unknown };

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  tools: ToolDefinition[];
  signal?: AbortSignal;
}

/** One model turn. The chat service runs the tools and asks for the next. */
export interface LlmProvider {
  streamChat(request: LlmRequest): AsyncIterable<LlmEvent>;
}
