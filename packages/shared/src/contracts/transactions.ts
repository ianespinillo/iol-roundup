import { z } from 'zod';
import {
  DECLINE_REASONS,
  INTENT_REASONS,
  INTENT_STATUSES,
  ORDER_STATUSES,
  TRANSACTION_STATUSES,
} from '../enums.js';
import { centsSchema } from '../money.js';
import {
  idSchema,
  marketSchema,
  pageQuerySchema,
  symbolSchema,
  timestampSchema,
} from './common.js';
import { routeGraphSchema } from './routes.js';
import { residualPolicySchema, strategySchema } from './strategy.js';
import { operationCentsSchema } from './wallet.js';

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const idempotencyKeySchema = z.string().min(1).max(200);

/** `POST /simulator/purchase`; responds with `transactionDetailSchema`. */
export const purchaseRequestSchema = z.object({
  merchantId: idSchema,
  amountCents: operationCentsSchema,
  /** Defaults to the caller's current card. */
  cardToken: z.string().min(1).max(100).optional(),
});
export type PurchaseRequest = z.input<typeof purchaseRequestSchema>;

export const investmentIntentSchema = z.object({
  id: idSchema,
  symbol: symbolSchema,
  market: marketSchema,
  amountCents: centsSchema,
  reason: z.enum(INTENT_REASONS),
  routeNodeId: z.string().nullable(),
  status: z.enum(INTENT_STATUSES),
  /** Money that did not buy anything; `null` until the intent is settled. */
  residualCents: centsSchema.nullable(),
  /** Where that money went. */
  residualPolicy: residualPolicySchema.nullable(),
});
export type InvestmentIntent = z.output<typeof investmentIntentSchema>;

export const orderSchema = z.object({
  id: idSchema,
  intentId: idSchema,
  iolOrderNumber: z.string().nullable(),
  symbol: symbolSchema,
  market: marketSchema,
  quantity: z.number().int(),
  limitPriceCents: centsSchema,
  filledQuantity: z.number().int(),
  avgPriceCents: centsSchema.nullable(),
  feesCents: centsSchema,
  /** Earmarked money spent in this order on top of the intent amount. */
  earmarkCents: centsSchema,
  status: z.enum(ORDER_STATUSES),
  createdAt: timestampSchema,
});
export type Order = z.output<typeof orderSchema>;

/** Which balances covered the amount to invest (planning 5.1). */
export const fundingBreakdownSchema = z.object({
  requiredCents: centsSchema,
  /** Part of `requiredCents` funded by the IOL account (demo card mode). */
  iolCents: centsSchema.optional(),
  /** Part of `requiredCents` taken from each source; zero when cancelled. */
  spendableCents: centsSchema,
  carryOverCents: centsSchema,
  investableCents: centsSchema,
  /** `CARRY_OVER` left after coverage, added to this purchase. */
  carryInCents: centsSchema,
  shortfallCents: centsSchema,
  /** Balances after paying the expense, before covering the investment. */
  balancesBefore: z.object({
    spendableCents: centsSchema,
    carryOverCents: centsSchema,
    investableFreeCents: centsSchema,
  }),
});
export type FundingBreakdown = z.output<typeof fundingBreakdownSchema>;

/** Strategy and active route as they were when the purchase was made. */
export const strategySnapshotSchema = z.object({
  strategy: strategySchema,
  route: z
    .object({
      id: idSchema,
      name: z.string(),
      version: z.number().int(),
      graph: routeGraphSchema,
      residual: residualPolicySchema,
    })
    .nullable(),
});
export type StrategySnapshot = z.output<typeof strategySnapshotSchema>;

/** One row of `GET /transactions`. */
export const transactionSchema = z.object({
  id: idSchema,
  cardId: idSchema,
  merchant: z.object({ id: idSchema, name: z.string() }),
  amountCents: centsSchema,
  roundedCents: centsSchema,
  roundupCents: centsSchema,
  fixedCents: centsSchema,
  carryInCents: centsSchema,
  investableCents: centsSchema,
  status: z.enum(TRANSACTION_STATUSES),
  declineReason: z.enum(DECLINE_REASONS).nullable(),
  /** Missing money when the investment was cancelled, otherwise zero. */
  shortfallCents: centsSchema,
  createdAt: timestampSchema,
  intents: z.array(investmentIntentSchema),
});
export type Transaction = z.output<typeof transactionSchema>;

/** `GET /transactions/:id`: the full trace. */
export const transactionDetailSchema = transactionSchema.extend({
  fundingBreakdown: fundingBreakdownSchema.nullable(),
  strategySnapshot: strategySnapshotSchema.nullable(),
  orders: z.array(orderSchema),
});
export type TransactionDetail = z.output<typeof transactionDetailSchema>;

/** `GET /transactions` query string. */
export const transactionFiltersSchema = pageQuerySchema.extend({
  status: z.enum(TRANSACTION_STATUSES).optional(),
  merchantId: idSchema.optional(),
  from: timestampSchema.optional(),
  to: timestampSchema.optional(),
});
export type TransactionFilters = z.output<typeof transactionFiltersSchema>;

export const transactionListSchema = z.object({
  items: z.array(transactionSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
});
export type TransactionList = z.output<typeof transactionListSchema>;
