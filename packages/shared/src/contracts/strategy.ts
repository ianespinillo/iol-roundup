import { z } from 'zod';
import { DESTINATION_MODES, INTENT_REASONS, ROUNDING_LEVELS } from '../enums.js';
import { centsSchema, positiveCentsSchema } from '../money.js';
import { idSchema, marketSchema, symbolSchema } from './common.js';
import { MAX_OPERATION_CENTS } from './wallet.js';

/** Leftover policy (planning 4.2 and 5.4). */
export const residualPolicySchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('NEXT_TRANSACTION') }),
  z.object({
    mode: z.literal('TARGET'),
    symbol: symbolSchema,
    market: marketSchema,
  }),
]);
export type ResidualPolicy = z.output<typeof residualPolicySchema>;

/** `PUT /strategy` (body) */
export const strategyUpdateSchema = z.object({
  roundingLevel: z.enum(ROUNDING_LEVELS),
  fixedAmountCents: centsSchema.refine(
    (value) => value <= MAX_OPERATION_CENTS,
    'amount is too large',
  ),
  destinationMode: z.enum(DESTINATION_MODES),
  /** Only used with `MERCHANT_PERCENT`. */
  merchantPercent: z.number().int().min(0).max(100),
  fallbackResidual: residualPolicySchema,
  defaultSymbol: symbolSchema,
});
export type StrategyUpdate = z.output<typeof strategyUpdateSchema>;

/** `GET /strategy` */
export const strategySchema = strategyUpdateSchema.extend({
  activeRouteId: idSchema.nullable(),
});
export type Strategy = z.output<typeof strategySchema>;

export const destinationSchema = z.object({
  symbol: symbolSchema,
  market: marketSchema,
  amountCents: centsSchema,
  reason: z.enum(INTENT_REASONS),
  routeNodeId: z.string().nullable(),
});
export type Destination = z.output<typeof destinationSchema>;

/** `POST /strategy/preview` */
export const strategyPreviewRequestSchema = z.object({
  amountCents: positiveCentsSchema,
  merchantId: idSchema,
});

export const strategyPreviewSchema = z.object({
  amountCents: centsSchema,
  roundedCents: centsSchema,
  roundupCents: centsSchema,
  fixedCents: centsSchema,
  requiredCents: centsSchema,
  carryInCents: centsSchema,
  investableCents: centsSchema,
  destinations: z.array(destinationSchema),
});
export type StrategyPreview = z.output<typeof strategyPreviewSchema>;
