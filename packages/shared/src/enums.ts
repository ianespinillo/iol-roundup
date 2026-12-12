export const USER_STATUSES = ['PENDING', 'ACTIVE', 'BLOCKED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const USER_ROLES = ['USER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const CARD_STATUSES = ['ACTIVE', 'FROZEN', 'CANCELLED'] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

/** Per-user wallet accounts (planning 4.1). */
export const USER_ACCOUNT_TYPES = [
  'SPENDABLE',
  'INVESTABLE',
  'RESERVED',
  'CARRY_OVER',
  'EARMARKED',
] as const;
export type UserAccountType = (typeof USER_ACCOUNT_TYPES)[number];

/** Counterparts outside any user wallet, so every journal sums to zero. */
export const SYSTEM_ACCOUNT_TYPES = [
  'FUNDING',
  'MERCHANT',
  'MARKET',
  'FEES',
] as const;
export type SystemAccountType = (typeof SYSTEM_ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPES = [
  ...USER_ACCOUNT_TYPES,
  ...SYSTEM_ACCOUNT_TYPES,
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const LEDGER_REF_TYPES = [
  'TOP_UP',
  'PURCHASE',
  'ORDER',
  'ADJUSTMENT',
] as const;
export type LedgerRefType = (typeof LEDGER_REF_TYPES)[number];

export const INSTRUMENT_TYPES = ['CEDEAR', 'ACCION', 'ETF', 'FCI'] as const;
export type InstrumentType = (typeof INSTRUMENT_TYPES)[number];

export const ROUNDING_LEVELS = [
  'NONE',
  'PESO',
  'DECENA',
  'CENTENA',
  'MIL',
] as const;
export type RoundingLevel = (typeof ROUNDING_LEVELS)[number];

export const DESTINATION_MODES = [
  'MERCHANT_FIRST',
  'ROUTE_ONLY',
  'MERCHANT_PERCENT',
] as const;
export type DestinationMode = (typeof DESTINATION_MODES)[number];

export const ROUTE_SOURCES = ['CHAT', 'MANUAL'] as const;
export type RouteSource = (typeof ROUTE_SOURCES)[number];

export const ROUTE_STATUSES = ['DRAFT', 'SAVED'] as const;
export type RouteStatus = (typeof ROUTE_STATUSES)[number];

export const TRANSACTION_STATUSES = [
  'AUTHORIZED',
  'ROUNDED',
  'ALLOCATED',
  'EXECUTING',
  'SETTLED',
  'PARTIALLY_SETTLED',
  'FAILED',
  'INVESTMENT_CANCELLED',
  'DECLINED',
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const DECLINE_REASONS = [
  'INSUFFICIENT_FUNDS',
  'CARD_FROZEN',
  'CARD_CANCELLED',
  'DAILY_LIMIT',
] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

export const INTENT_REASONS = [
  'MERCHANT',
  'ROUTE_NODE',
  'DEFAULT_ETF',
  'EARMARK',
] as const;
export type IntentReason = (typeof INTENT_REASONS)[number];

export const INTENT_STATUSES = [
  'PENDING',
  'ORDERED',
  'RESIDUAL',
  'DONE',
  'FAILED',
] as const;
export type IntentStatus = (typeof INTENT_STATUSES)[number];

export const ORDER_STATUSES = [
  'QUEUED_MARKET_CLOSED',
  'SENT',
  'PARTIAL',
  'FILLED',
  'REJECTED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const CHAT_ROLES = ['user', 'assistant', 'tool'] as const;
export type ChatRole = (typeof CHAT_ROLES)[number];
