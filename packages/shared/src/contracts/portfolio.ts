import { z } from 'zod';
import { INSTRUMENT_TYPES } from '../enums.js';
import { centsSchema, signedCentsSchema } from '../money.js';
import { marketSchema, symbolSchema, timestampSchema } from './common.js';

export const positionSchema = z.object({
  symbol: symbolSchema,
  market: marketSchema,
  quantity: z.number().int(),
  costBasisCents: centsSchema,
  marketPriceCents: centsSchema.nullable(),
  marketValueCents: centsSchema.nullable(),
  resultCents: signedCentsSchema.nullable(),
});
export type Position = z.output<typeof positionSchema>;

/** `GET /portfolio` */
export const portfolioSchema = z.object({
  positions: z.array(positionSchema),
  totalCostCents: centsSchema,
  totalValueCents: centsSchema,
});
export type Portfolio = z.output<typeof portfolioSchema>;

/** `GET /market/quote/:symbol` */
export const quoteSchema = z.object({
  symbol: symbolSchema,
  market: marketSchema,
  lastCents: centsSchema,
  bidCents: centsSchema.nullable(),
  askCents: centsSchema.nullable(),
  asOf: timestampSchema,
});
export type Quote = z.output<typeof quoteSchema>;

/** `GET /market/search?q=` */
export const marketSearchQuerySchema = z.object({ q: z.string().min(1).max(40) });
export const marketSearchSchema = z.object({
  items: z.array(
    z.object({
      symbol: symbolSchema,
      market: marketSchema,
      description: z.string(),
      instrumentType: z.enum(INSTRUMENT_TYPES),
    }),
  ),
});
export type MarketSearch = z.output<typeof marketSearchSchema>;

/** `GET /market/instruments`: the whole list, for the client to filter. */
export const marketInstrumentsSchema = marketSearchSchema;
