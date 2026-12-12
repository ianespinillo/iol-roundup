import { z } from 'zod';
import { centsSchema, signedCentsSchema } from '../money.js';
import { timestampSchema } from './common.js';

/** Currencies of the IOL account. The API writes them as ARS/USD or AR$/US$. */
export const IOL_CURRENCIES = ['ARS', 'USD'] as const;
export type IolCurrency = (typeof IOL_CURRENCIES)[number];

const termBalancesSchema = z.object({
  t0: centsSchema,
  t1: centsSchema,
  t2: centsSchema,
  t3: centsSchema,
});

/** Balances of one currency, per settlement term and in cents. */
export const iolCurrencyBalanceSchema = z.object({
  currency: z.enum(IOL_CURRENCIES),
  totalsCents: termBalancesSchema,
  availableCents: termBalancesSchema,
  committedCents: termBalancesSchema,
  availableForWithdrawalCents: centsSchema,
});
export type IolCurrencyBalance = z.output<typeof iolCurrencyBalanceSchema>;

export const iolBalancesSchema = z.object({
  ars: iolCurrencyBalanceSchema,
  usd: iolCurrencyBalanceSchema,
});
export type IolBalances = z.output<typeof iolBalancesSchema>;

/** One real holding of the IOL account. */
export const iolPositionSchema = z.object({
  symbol: z.string().min(1).max(40),
  name: z.string(),
  instrumentType: z.string(),
  currency: z.enum(IOL_CURRENCIES),
  quantity: z.number(),
  averageEntryPriceCents: centsSchema,
  totalCostCents: centsSchema,
  currentPriceCents: centsSchema,
  marketValueCents: centsSchema,
  unrealizedPlCents: signedCentsSchema,
  unrealizedPlPercent: z.number(),
  portfolioWeightPercent: z.number(),
});
export type IolPosition = z.output<typeof iolPositionSchema>;

/** `GET /iol/account`: the real IOL account, read only. */
export const iolAccountSchema = z.object({
  asOf: timestampSchema,
  balances: iolBalancesSchema,
  positions: z.array(iolPositionSchema),
  positionsCount: z.number().int().min(0),
  totalMarketValueCents: centsSchema,
});
export type IolAccount = z.output<typeof iolAccountSchema>;

/** One movement of the real account: deposit, withdrawal, buy, sell, ... */
export const iolActivitySchema = z.object({
  id: z.string(),
  ticketId: z.string(),
  /** English activity_type from IOL (`Deposit`, `Buy`, `Sell`, ...). */
  type: z.string(),
  typeId: z.number().int(),
  accountType: z.string(),
  tradeDate: timestampSchema,
  settlementDate: timestampSchema,
  quantity: z.number(),
  priceCents: centsSchema,
  currency: z.enum(IOL_CURRENCIES),
  /** Positive for money in, negative for money out. */
  netAmountCents: signedCentsSchema,
  feesCents: centsSchema,
  status: z.string(),
  /** Filled from the operations list when the ticket matches. */
  symbol: z.string().nullable(),
  description: z.string().nullable(),
});
export type IolActivity = z.output<typeof iolActivitySchema>;

/** `GET /iol/activities` */
export const iolActivityListSchema = z.object({
  items: z.array(iolActivitySchema),
  total: z.number().int().min(0),
});
export type IolActivityList = z.output<typeof iolActivityListSchema>;

export const IOL_ACTIVITY_MOVEMENT_TYPES = [
  'all',
  'deposit',
  'extraction',
  'debit',
  'credit',
  'operation',
  'currency_buy',
  'currency_sell',
] as const;
export const IOL_ACTIVITY_STATES = ['all', 'completed', 'pending', 'cancelled'] as const;
export const IOL_ACTIVITY_CURRENCIES = ['all', ...IOL_CURRENCIES] as const;


/** Query of `GET /iol/activities`; `from`/`to` default to the last 30 days. */
export const iolActivityFiltersSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  movementType: z.enum(IOL_ACTIVITY_MOVEMENT_TYPES).default('all'),
  state: z.enum(IOL_ACTIVITY_STATES).default('all'),
  currency: z.enum(IOL_ACTIVITY_CURRENCIES).default('all'),
});
export type IolActivityFilters = z.output<typeof iolActivityFiltersSchema>;
