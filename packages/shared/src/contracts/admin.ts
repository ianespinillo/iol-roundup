import { z } from 'zod';
import { INTENT_STATUSES } from '../enums.js';
import { idSchema, marketSchema, symbolSchema, timestampSchema } from './common.js';
import { orderSchema } from './transactions.js';

/** `GET /admin/reconciliation`: omnibus position against the user subledgers. */
export const reconciliationSchema = z.object({
  items: z.array(
    z.object({
      symbol: symbolSchema,
      market: marketSchema,
      omnibusQuantity: z.number().int(),
      subledgerQuantity: z.number().int(),
      difference: z.number().int(),
    }),
  ),
  checkedAt: timestampSchema,
});
export type Reconciliation = z.output<typeof reconciliationSchema>;

/** One row of `GET /admin/orders`, and the answer of the retry endpoint. */
export const adminOrderSchema = orderSchema.extend({
  userId: idSchema,
  transactionId: idSchema,
  /** `FAILED` is what `POST /admin/orders/:id/retry` accepts. */
  intentStatus: z.enum(INTENT_STATUSES),
  rawResponse: z.unknown(),
  /** Nobody knows whether IOL received it; check there before retrying. */
  needsReview: z.boolean(),
});
export type AdminOrder = z.output<typeof adminOrderSchema>;

/** Optional body of `POST /admin/orders/:id/retry`. */
export const retryOrderSchema = z
  .object({
    /** Required to retry an order that `needsReview`. */
    confirmedNotPlaced: z.boolean().optional(),
  })
  .prefault({});

/** `GET /admin/orders`, newest first. */
export const adminOrderListSchema = z.object({
  items: z.array(adminOrderSchema),
});
export type AdminOrderList = z.output<typeof adminOrderListSchema>;

export const mcpToolCallSchema = z.object({
  id: idSchema,
  userId: idSchema,
  sessionId: idSchema.nullable(),
  tool: z.string(),
  input: z.unknown(),
  output: z.unknown(),
  durationMs: z.number().int(),
  error: z.string().nullable(),
  createdAt: timestampSchema,
});

export const mcpToolCallListSchema = z.object({
  items: z.array(mcpToolCallSchema),
});
