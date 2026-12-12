import { z } from 'zod';
import { INSTRUMENT_TYPES } from '../enums.js';
import { idSchema, marketSchema, symbolSchema } from './common.js';

export const merchantInstrumentSchema = z.object({
  symbol: symbolSchema,
  market: marketSchema,
  instrumentType: z.enum(INSTRUMENT_TYPES),
});
export type MerchantInstrument = z.output<typeof merchantInstrumentSchema>;

export const merchantSchema = z.object({
  id: idSchema,
  name: z.string(),
  mcc: z.string().length(4),
  logoUrl: z.string().nullable(),
  instrument: merchantInstrumentSchema.nullable(),
});
export type Merchant = z.output<typeof merchantSchema>;

/** `GET /merchants` */
export const merchantListSchema = z.object({ items: z.array(merchantSchema) });

/**
 * `PUT /admin/merchants/:id/instrument` (body); responds with `merchantSchema`.
 * `DELETE` on the same path removes the mapping.
 */
export const merchantInstrumentRequestSchema = merchantInstrumentSchema;
