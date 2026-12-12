import { z } from 'zod';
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

/** `GET /admin/orders` */
export const adminOrderListSchema = z.object({
  items: z.array(
    orderSchema.extend({ userId: idSchema, rawResponse: z.unknown() }),
  ),
});
export type AdminOrderList = z.output<typeof adminOrderListSchema>;
