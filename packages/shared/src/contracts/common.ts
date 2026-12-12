import { z } from 'zod';

export const idSchema = z.uuid();
export const timestampSchema = z.iso.datetime();

/** Instrument ticker, e.g. `MCD`, `SPY`. */
export const symbolSchema = z
  .string()
  .regex(/^[A-Z0-9.]{1,15}$/, 'invalid symbol');
export const marketSchema = z.string().min(1).max(10);
export const DEFAULT_MARKET = 'bCBA';

export const instrumentRefSchema = z.object({
  symbol: symbolSchema,
  market: marketSchema,
});

/** Query strings arrive as text. */
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Body of every error response. */
export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  code: z.string(),
  message: z.string(),
  issues: z
    .array(z.object({ path: z.string(), message: z.string() }))
    .optional(),
});
export type ApiError = z.output<typeof apiErrorSchema>;
