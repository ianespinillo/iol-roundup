import { z } from 'zod';
import { CHAT_ROLES } from '../enums.js';
import { idSchema, timestampSchema } from './common.js';
import { routeGraphSchema } from './routes.js';
import { residualPolicySchema } from './strategy.js';

export const routeProposalSchema = z.object({
  name: z.string(),
  graph: routeGraphSchema,
  residual: residualPolicySchema,
  /** Saved route this draft edits; absent for a new one. Nothing is saved. */
  routeId: idSchema.optional(),
});
export type RouteProposal = z.output<typeof routeProposalSchema>;

/** `POST /chat/sessions` */
export const chatSessionSchema = z.object({
  id: idSchema,
  createdAt: timestampSchema,
});

export const chatMessageSchema = z.object({
  id: idSchema,
  role: z.enum(CHAT_ROLES),
  content: z.string(),
  routeProposal: routeProposalSchema.nullable(),
  createdAt: timestampSchema,
});
export type ChatMessageDto = z.output<typeof chatMessageSchema>;

/** `GET /chat/sessions`, newest first. */
export const chatSessionListSchema = z.object({
  items: z.array(chatSessionSchema),
});

/** `GET /chat/sessions/:id/messages`, oldest first. */
export const chatMessageListSchema = z.object({
  items: z.array(chatMessageSchema),
});

/** `POST /chat/sessions/:id/messages` (body); the answer is an SSE stream. */
export const chatMessageRequestSchema = z.object({
  content: z.string().trim().min(1).max(4_000),
});

/** JSON carried by each SSE `data:` line. */
export const chatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), delta: z.string() }),
  z.object({
    type: z.literal('tool_call'),
    id: z.string(),
    name: z.string(),
    status: z.enum(['started', 'completed', 'failed']),
  }),
  z.object({
    type: z.literal('tool_result'),
    id: z.string(),
    name: z.string(),
    ok: z.boolean(),
  }),
  z.object({
    type: z.literal('route_proposal'),
    proposal: routeProposalSchema,
  }),
  z.object({
    type: z.literal('route_saved'),
    routeId: idSchema,
    name: z.string(),
  }),
  z.object({ type: z.literal('done'), messageId: idSchema }),
  z.object({
    type: z.literal('error'),
    message: z.string(),
    code: z.string().optional(),
  }),
]);
export type ChatStreamEvent = z.output<typeof chatStreamEventSchema>;
