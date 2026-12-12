import { z } from 'zod';
import { centsSchema, positiveCentsSchema } from '../money.js';
import { timestampSchema } from './common.js';
import { IOL_CURRENCIES } from './iol-account.js';

export const TRADING_COUNTRIES = ['AR', 'US'] as const;
export const TRADING_MARKETS = ['BCBA', 'NYSE', 'NASDAQ'] as const;
export const TRADING_SIDES = ['buy', 'sell'] as const;
export const TRADING_ORDER_TYPES = ['limit', 'market'] as const;
export const TRADING_SETTLEMENT_TERMS = ['T0', 'T1', 'T2'] as const;
export const TRADING_QUOTE_TERMS = ['T0', 'T1'] as const;

export const tradingCountrySchema = z.enum(TRADING_COUNTRIES);
export const tradingMarketSchema = z.enum(TRADING_MARKETS);
export const tradingSideSchema = z.enum(TRADING_SIDES);
export const tradingOrderTypeSchema = z.enum(TRADING_ORDER_TYPES);
export const tradingSettlementTermSchema = z.enum(TRADING_SETTLEMENT_TERMS);

export const tradingAssetTypeSchema = z.object({
  /** e.g. `acciones`, `bonos`, `cedears`, `adrs`. */
  id: z.string(),
  name: z.string(),
});
export type TradingAssetType = z.output<typeof tradingAssetTypeSchema>;

export const tradingPanelSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type TradingPanel = z.output<typeof tradingPanelSchema>;

export const tradingAssetTypeListSchema = z.object({
  items: z.array(tradingAssetTypeSchema),
});
export const tradingPanelListSchema = z.object({
  items: z.array(tradingPanelSchema),
});

/** One row of the screener, with its book when IOL publishes one. */
export const tradingAssetSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  market: tradingMarketSchema,
  currency: z.enum(IOL_CURRENCIES),
  lastCents: centsSchema,
  bidCents: centsSchema.nullable(),
  askCents: centsSchema.nullable(),
  changePercent: z.number(),
  volume: z.number(),
});
export type TradingAsset = z.output<typeof tradingAssetSchema>;

export const tradingAssetListSchema = z.object({
  items: z.array(tradingAssetSchema),
  total: z.number().int().min(0),
});
export type TradingAssetList = z.output<typeof tradingAssetListSchema>;

/** Trading rules of one asset. */
export const tradingAssetDetailSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  market: tradingMarketSchema,
  currency: z.enum(IOL_CURRENCIES),
  assetType: z.string(),
  country: z.string(),
  defaultSettlementTerm: tradingSettlementTermSchema,
  lotSize: z.number().int().positive(),
  minimumQuantity: z.number(),
  minimumInvestmentCents: centsSchema,
});
export type TradingAssetDetail = z.output<typeof tradingAssetDetailSchema>;

export const tradingQuoteSchema = z.object({
  symbol: z.string(),
  market: tradingMarketSchema,
  currency: z.enum(IOL_CURRENCIES),
  lastCents: centsSchema,
  bidCents: centsSchema.nullable(),
  askCents: centsSchema.nullable(),
  lotSize: z.number().int().positive(),
  asOf: timestampSchema,
  maturityDate: z.string().nullable(),
});
export type TradingQuote = z.output<typeof tradingQuoteSchema>;

/** Body of `POST /trading/orders` and `POST /trading/estimate`. */
export const tradingOrderInputSchema = z
  .object({
    symbol: z.string().min(1).max(40),
    market: tradingMarketSchema,
    side: tradingSideSchema,
    orderType: tradingOrderTypeSchema,
    /** Exactly one of `quantity` and `notionalCents`. */
    quantity: z.number().positive().optional(),
    notionalCents: positiveCentsSchema.optional(),
    /** Required for a limit order. */
    limitPriceCents: positiveCentsSchema.optional(),
    settlementTerm: tradingSettlementTermSchema.default('T1'),
    dueDate: z.iso.date().optional(),
  })
  .superRefine((value, ctx) => {
    if ((value.quantity === undefined) === (value.notionalCents === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'use quantity or notionalCents, not both',
        path: ['quantity'],
      });
    }
    if (value.orderType === 'limit' && value.limitPriceCents === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'limitPriceCents is required for a limit order',
        path: ['limitPriceCents'],
      });
    }
  });
export type TradingOrderInput = z.output<typeof tradingOrderInputSchema>;

export const tradingEstimateSchema = z.object({
  amountCents: centsSchema,
  currency: z.enum(IOL_CURRENCIES),
  commissionCents: centsSchema,
  vatCents: centsSchema,
  marketFeeCents: centsSchema,
});
export type TradingEstimate = z.output<typeof tradingEstimateSchema>;

export const TRADING_OUTCOMES = ['accepted', 'failed', 'unknown'] as const;
export const tradingOrderResultSchema = z.object({
  outcome: z.enum(TRADING_OUTCOMES),
  orderId: z.string().nullable(),
  message: z.string().nullable(),
});
export type TradingOrderResult = z.output<typeof tradingOrderResultSchema>;

/** `GET /trading/config` */
export const tradingConfigSchema = z.object({
  enabled: z.boolean(),
  maxOrderCents: centsSchema,
  /** Why trading is disabled; `null` when it is enabled. */
  reason: z.string().nullable(),
});
export type TradingConfig = z.output<typeof tradingConfigSchema>;

export const tradingCancelSchema = z.object({ cancelled: z.boolean() });
export type TradingCancel = z.output<typeof tradingCancelSchema>;

export const TRADING_ORDER_STATUSES = [
  'pending',
  'executed',
  'cancelled',
  'rejected',
  'unknown',
] as const;
export const tradingOrderStatusSchema = z.object({
  orderId: z.string(),
  status: z.enum(TRADING_ORDER_STATUSES),
  symbol: z.string().nullable(),
  executedQuantity: z.number(),
  executedPriceCents: centsSchema.nullable(),
  executedAmountCents: centsSchema.nullable(),
});
export type TradingOrderStatus = z.output<typeof tradingOrderStatusSchema>;

export const tradingAssetsQuerySchema = z.object({
  country: tradingCountrySchema.default('AR'),
  type: z.string().min(1),
  panel: z.string().min(1),
  term: z.enum(TRADING_QUOTE_TERMS).default('T0'),
});
export type TradingAssetsQuery = z.output<typeof tradingAssetsQuerySchema>;

export const tradingCountryQuerySchema = z.object({
  country: tradingCountrySchema.default('AR'),
});

export const tradingPanelsQuerySchema = z.object({
  country: tradingCountrySchema.default('AR'),
  type: z.string().min(1),
});

export const tradingAssetQuerySchema = z.object({
  market: tradingMarketSchema,
});

export const tradingQuoteQuerySchema = z.object({
  market: tradingMarketSchema,
  term: z.enum(TRADING_QUOTE_TERMS).default('T0'),
});

export const tradingOrderStatusQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});
