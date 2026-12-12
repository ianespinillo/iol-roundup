import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ChatMessageDto,
  type ChatStreamEvent,
  type RouteProposal,
  routeProposalSchema,
} from '@iol-roundup/shared';
import { and, asc, desc, eq } from 'drizzle-orm';
import { ApiException } from '../common/api-exception.js';
import { DB, type Db } from '../db/db.js';
import { chatMessages, chatSessions } from '../db/schema.js';
import {
  LLM,
  type LlmEvent,
  type LlmMessage,
  type LlmProvider,
  type ToolCall,
  type ToolDefinition,
  type ToolResult,
} from '../llm/llm-provider.js';
import { McpService } from '../mcp/mcp.service.js';
import {
  ChatTools,
  LOCAL_TOOLS,
  type ToolContext,
  type ToolOutcome,
} from './chat-tools.js';
import { SYSTEM_PROMPT } from './system-prompt.js';

/** Model turns per message: bounds the cost of a model that keeps calling. */
const MAX_TURNS = 8;
const HISTORY_LIMIT = 40;

const localNames = new Set(LOCAL_TOOLS.map((tool) => tool.name));
/** The latest user message is an explicit yes to create/modify a route. */
const AFFIRMATIVE =
  /(^|[\s,.;:!?¿¡])(si|sí|dale|ok|okay|de acuerdo|perfecto|adelante|hacelo|hacela|creala|crealo|armala|armalo|modificala|modificalo|confirmo|confirmado)(?=$|[\s,.;:!?])/i;

type MessageRow = typeof chatMessages.$inferSelect;
type TurnEnd = Extract<LlmEvent, { type: 'end' }>;

interface Answer {
  text: string;
  proposal: RouteProposal | null;
  messageId?: string;
}

const failure = (code: string, message: string): ChatStreamEvent => ({
  type: 'error',
  code,
  message,
});

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(LLM) private readonly llm: LlmProvider | null,
    private readonly tools: ChatTools,
    private readonly mcp: McpService,
  ) {}

  async createSession(userId: string) {
    const [row] = await this.db
      .insert(chatSessions)
      .values({ userId })
      .returning();
    return this.toSession(row!);
  }

  async listSessions(userId: string) {
    const rows = await this.db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.userId, userId))
      .orderBy(desc(chatSessions.createdAt), desc(chatSessions.id));
    return rows.map((row) => this.toSession(row));
  }

  async listMessages(
    userId: string,
    sessionId: string,
  ): Promise<ChatMessageDto[]> {
    await this.requireSession(userId, sessionId);
    return (await this.messages(sessionId)).map((row) => this.toMessage(row));
  }

  /**
   * Checks and stores the question, so those errors are plain HTTP ones, and
   * returns the answer as a stream of events.
   */
  async send(
    userId: string,
    sessionId: string,
    content: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<ChatStreamEvent>> {
    await this.requireSession(userId, sessionId);
    if (!this.llm) {
      throw new ApiException(
        503,
        'LLM_NOT_CONFIGURED',
        'The chat is not configured: the server has no LLM_API_KEY',
      );
    }
    await this.db
      .insert(chatMessages)
      .values({ sessionId, role: 'user', content });
    return this.answer(this.llm, userId, sessionId, signal);
  }

  private async *answer(
    llm: LlmProvider,
    userId: string,
    sessionId: string,
    signal: AbortSignal,
  ): AsyncIterable<ChatStreamEvent> {
    const answer: Answer = { text: '', proposal: null };
    try {
      const error = yield* this.converse(llm, userId, sessionId, answer, signal);
      if (error) {
        yield error;
        return;
      }
      await this.save(sessionId, answer);
      yield { type: 'done', messageId: answer.messageId! };
    } catch (error) {
      this.logger.error(
        `Chat answer failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      yield failure('LLM_UNAVAILABLE', 'The assistant could not answer');
    } finally {
      // Whatever the user already saw stays in the history.
      if (!answer.messageId && (answer.text || answer.proposal)) {
        await this.save(sessionId, answer);
      }
    }
  }

  /** Model turns and tool calls until it answers; returns why it could not. */
  private async *converse(
    llm: LlmProvider,
    userId: string,
    sessionId: string,
    answer: Answer,
    signal: AbortSignal,
  ): AsyncGenerator<ChatStreamEvent, ChatStreamEvent | undefined> {
    const rows = await this.messages(sessionId);
    const context: ToolContext = {
      userId,
      draft: this.lastDraft(rows),
      confirmed: this.confirmed(rows),
    };
    const messages = this.history(rows);
    const tools: ToolDefinition[] = [
      ...LOCAL_TOOLS,
      ...(await this.mcp.tools()).filter((tool) => !localNames.has(tool.name)),
    ];

    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      signal.throwIfAborted();
      let text = '';
      let end: TurnEnd | undefined;
      for await (const event of llm.streamChat({
        system: SYSTEM_PROMPT,
        messages,
        tools,
        signal,
      })) {
        if (event.type === 'end') {
          end = event;
          continue;
        }
        if (!text && answer.text) {
          answer.text += '\n\n';
          yield { type: 'text', delta: '\n\n' };
        }
        text += event.delta;
        answer.text += event.delta;
        yield event;
      }
      if (!end) throw new Error('the model stream ended early');
      if (end.stop === 'refusal') {
        return failure('LLM_REFUSAL', 'The assistant declined to answer that');
      }
      if (end.stop === 'max_tokens') {
        return failure('LLM_TRUNCATED', 'The answer was too long and was cut');
      }
      if (end.toolCalls.length === 0) return undefined;

      messages.push({ role: 'assistant', content: text, raw: end.raw });
      const results: ToolResult[] = [];
      for (const call of end.toolCalls) {
        const { id, name } = call;
        yield { type: 'tool_call', id, name, status: 'started' };
        const outcome = await this.run(context, sessionId, call);
        if (outcome.proposal) {
          answer.proposal = outcome.proposal;
          yield { type: 'route_proposal', proposal: outcome.proposal };
        }
        if (outcome.saved) {
          yield {
            type: 'route_saved',
            routeId: outcome.saved.id,
            name: outcome.saved.name,
          };
        }
        const ok = !outcome.isError;
        yield { type: 'tool_result', id, name, ok };
        yield {
          type: 'tool_call',
          id,
          name,
          status: ok ? 'completed' : 'failed',
        };
        results.push({
          id,
          content: outcome.content,
          isError: outcome.isError,
        });
      }
      messages.push({ role: 'tool', results });
    }
    return failure('TOOL_LIMIT', 'The assistant used too many tools');
  }

  /** Only an explicit yes in the latest message unlocks route changes. */
  private confirmed(rows: MessageRow[]): boolean {
    const last = [...rows].reverse().find((row) => row.role === 'user');
    return last ? AFFIRMATIVE.test(last.content) : false;
  }

  /** A local tool, or else the MCP server, which denies what is not allowed. */
  private async run(
    context: ToolContext,
    sessionId: string,
    { name, input }: ToolCall,
  ): Promise<ToolOutcome> {
    try {
      return localNames.has(name)
        ? await this.tools.run(context, name, input)
        : await this.mcp.call(
            { userId: context.userId, sessionId },
            name,
            input,
          );
    } catch (error) {
      this.logger.error(
        `Tool ${name} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { content: `tool ${name} failed`, isError: true };
    }
  }

  private history(rows: MessageRow[]): LlmMessage[] {
    const messages = rows.slice(-HISTORY_LIMIT).flatMap((row): LlmMessage[] => {
      if (row.role === 'user') return [{ role: 'user', content: row.content }];
      const draft = row.routeProposal
        ? `[Route draft shown to the user: ${JSON.stringify(row.routeProposal)}]`
        : '';
      const content = [row.content, draft].filter(Boolean).join('\n\n');
      return content ? [{ role: 'assistant', content }] : [];
    });
    // The conversation sent to a model starts with the user.
    return messages.slice(messages.findIndex((m) => m.role === 'user'));
  }

  private lastDraft(rows: MessageRow[]): RouteProposal | null {
    const found = rows.findLast((row) => row.routeProposal !== null);
    return found ? routeProposalSchema.parse(found.routeProposal) : null;
  }

  private async save(sessionId: string, answer: Answer): Promise<void> {
    const [row] = await this.db
      .insert(chatMessages)
      .values({
        sessionId,
        role: 'assistant',
        content: answer.text,
        routeProposal: answer.proposal,
      })
      .returning({ id: chatMessages.id });
    answer.messageId = row!.id;
  }

  private async requireSession(userId: string, id: string): Promise<void> {
    const [row] = await this.db
      .select({ id: chatSessions.id })
      .from(chatSessions)
      .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, userId)));
    if (!row) {
      throw new ApiException(404, 'CHAT_SESSION_NOT_FOUND', 'Chat not found');
    }
  }

  private messages(sessionId: string): Promise<MessageRow[]> {
    return this.db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, sessionId))
      .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id));
  }

  private toSession(row: typeof chatSessions.$inferSelect) {
    return { id: row.id, createdAt: row.createdAt.toISOString() };
  }

  private toMessage(row: MessageRow): ChatMessageDto {
    return {
      id: row.id,
      role: row.role,
      content: row.content,
      routeProposal: routeProposalSchema.nullable().parse(row.routeProposal),
      createdAt: row.createdAt.toISOString(),
    };
  }
}
