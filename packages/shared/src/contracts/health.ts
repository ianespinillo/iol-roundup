import { z } from 'zod';

/** `GET /health`. 503 when PostgreSQL is down; IOL problems only degrade. */
export const healthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  postgres: z.enum(['up', 'down']),
  /** `disabled` when no IOL credentials are configured. */
  iol: z.enum(['up', 'down', 'disabled']),
});
export type Health = z.output<typeof healthSchema>;
