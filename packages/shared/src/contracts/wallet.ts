import { z } from 'zod';
import { centsSchema, positiveCentsSchema } from '../money.js';
import { idSchema, marketSchema, symbolSchema, timestampSchema } from './common.js';

/** Highest amount accepted by a single top-up or purchase ($10.000.000.000). */
export const MAX_OPERATION_CENTS = 1_000_000_000_000n;

export const operationCentsSchema = positiveCentsSchema.refine(
  (value) => value <= MAX_OPERATION_CENTS,
  'amount is too large',
);

/** `POST /wallet/top-up`; responds with `walletBalancesSchema`. */
export const topUpRequestSchema = z.object({ amountCents: operationCentsSchema });
export type TopUpRequest = z.input<typeof topUpRequestSchema>;

/** `GET /wallet/balances` */
export const walletBalancesSchema = z.object({
  spendableCents: centsSchema,
  investableCents: centsSchema,
  /** `INVESTABLE` not already assigned to a purchase or pending intent. */
  investableFreeCents: centsSchema,
  reservedCents: centsSchema,
  carryOverCents: centsSchema,
  earmarkedCents: centsSchema,
});
export type WalletBalances = z.output<typeof walletBalancesSchema>;

/** `GET /earmarks` */
export const earmarkSchema = z.object({
  id: idSchema,
  symbol: symbolSchema,
  market: marketSchema,
  amountCents: centsSchema,
  sourceRouteId: idSchema.nullable(),
  updatedAt: timestampSchema,
});
export type Earmark = z.output<typeof earmarkSchema>;

export const earmarkListSchema = z.object({ items: z.array(earmarkSchema) });

/** `POST /earmarks/:id/release` */
export const earmarkReleaseResponseSchema = z.object({
  balances: walletBalancesSchema,
});
