/**
 * The whole data model of planning 4.1. Money is `bigint` cents everywhere.
 * JSON columns hold money as decimal integer strings.
 */
import {
  ACCOUNT_TYPES,
  CARD_STATUSES,
  CHAT_ROLES,
  DECLINE_REASONS,
  DESTINATION_MODES,
  INSTRUMENT_TYPES,
  INTENT_REASONS,
  INTENT_STATUSES,
  LEDGER_REF_TYPES,
  ORDER_STATUSES,
  ROUNDING_LEVELS,
  ROUTE_SOURCES,
  ROUTE_STATUSES,
  TRANSACTION_STATUSES,
  USER_ROLES,
  USER_STATUSES,
} from '@iol-roundup/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const cents = (name: string) => bigint(name, { mode: 'bigint' });
const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const userStatus = pgEnum('user_status', USER_STATUSES);
export const userRole = pgEnum('user_role', USER_ROLES);
export const cardStatus = pgEnum('card_status', CARD_STATUSES);
export const accountType = pgEnum('account_type', ACCOUNT_TYPES);
export const ledgerRefType = pgEnum('ledger_ref_type', LEDGER_REF_TYPES);
export const instrumentType = pgEnum('instrument_type', INSTRUMENT_TYPES);
export const roundingLevel = pgEnum('rounding_level', ROUNDING_LEVELS);
export const destinationMode = pgEnum('destination_mode', DESTINATION_MODES);
export const routeSource = pgEnum('route_source', ROUTE_SOURCES);
export const routeStatus = pgEnum('route_status', ROUTE_STATUSES);
export const transactionStatus = pgEnum(
  'transaction_status',
  TRANSACTION_STATUSES,
);
export const declineReason = pgEnum('decline_reason', DECLINE_REASONS);
export const intentReason = pgEnum('intent_reason', INTENT_REASONS);
export const intentStatus = pgEnum('intent_status', INTENT_STATUSES);
export const orderStatus = pgEnum('order_status', ORDER_STATUSES);
export const chatRole = pgEnum('chat_role', CHAT_ROLES);

export const users = pgTable('users', {
  id: id(),
  dniHash: text('dni_hash').notNull().unique(),
  dniEncrypted: bytea('dni_encrypted').notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  birthDate: date('birth_date').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  status: userStatus('status').notNull().default('PENDING'),
  role: userRole('role').notNull().default('USER'),
  createdAt: createdAt(),
});

export const cards = pgTable(
  'cards',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    token: text('token').notNull().unique(),
    panEncrypted: bytea('pan_encrypted').notNull(),
    last4: char('last4', { length: 4 }).notNull(),
    bin: char('bin', { length: 6 }).notNull(),
    expiryMonth: integer('expiry_month').notNull(),
    expiryYear: integer('expiry_year').notNull(),
    cvvHash: text('cvv_hash').notNull(),
    status: cardStatus('status').notNull().default('ACTIVE'),
    dailyLimitCents: cents('daily_limit_cents').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    // One live card per user (planning 5.5).
    uniqueIndex('cards_one_live_per_user')
      .on(table.userId)
      .where(sql`${table.status} <> 'CANCELLED'`),
  ],
);

/** One row per user and type; system counterparts have no user. */
export const walletAccounts = pgTable(
  'wallet_accounts',
  {
    id: id(),
    userId: uuid('user_id').references(() => users.id),
    type: accountType('type').notNull(),
  },
  (table) => [
    unique('wallet_accounts_user_type')
      .on(table.userId, table.type)
      .nullsNotDistinct(),
    // Only the system counterparts live outside a user wallet.
    check(
      'wallet_accounts_owner',
      sql`(${table.userId} IS NULL) = (${table.type} IN ('FUNDING', 'MERCHANT', 'MARKET', 'FEES'))`,
    ),
  ],
);

/** Double entry and immutable; see the triggers in the migrations. */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: id(),
    journalId: uuid('journal_id').notNull(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => walletAccounts.id),
    /** Positive is a credit, negative is a debit. */
    amountCents: cents('amount_cents').notNull(),
    refType: ledgerRefType('ref_type').notNull(),
    refId: uuid('ref_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('ledger_entries_account').on(table.accountId),
    index('ledger_entries_journal').on(table.journalId),
  ],
);

export const merchants = pgTable('merchants', {
  id: id(),
  name: text('name').notNull().unique(),
  mcc: char('mcc', { length: 4 }).notNull(),
  logoUrl: text('logo_url'),
});

export const merchantInstruments = pgTable('merchant_instruments', {
  merchantId: uuid('merchant_id')
    .primaryKey()
    .references(() => merchants.id, { onDelete: 'cascade' }),
  symbol: text('symbol').notNull(),
  market: text('market').notNull(),
  instrumentType: instrumentType('instrument_type').notNull(),
});

export const routes = pgTable(
  'routes',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    name: text('name').notNull(),
    source: routeSource('source').notNull(),
    status: routeStatus('status').notNull(),
    graph: jsonb('graph').notNull(),
    residual: jsonb('residual').notNull(),
    canvasState: jsonb('canvas_state'),
    version: integer('version').notNull().default(1),
    createdAt: createdAt(),
  },
  (table) => [index('routes_user').on(table.userId)],
);

export const strategies = pgTable('strategies', {
  id: id(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id),
  roundingLevel: roundingLevel('rounding_level').notNull(),
  fixedAmountCents: cents('fixed_amount_cents').notNull(),
  destinationMode: destinationMode('destination_mode').notNull(),
  merchantPercent: integer('merchant_percent').notNull(),
  fallbackResidual: jsonb('fallback_residual').notNull(),
  defaultSymbol: text('default_symbol').notNull(),
  activeRouteId: uuid('active_route_id').references(() => routes.id, {
    onDelete: 'set null',
  }),
});

export const transactions = pgTable(
  'transactions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id),
    merchantId: uuid('merchant_id')
      .notNull()
      .references(() => merchants.id),
    idempotencyKey: text('idempotency_key').notNull(),
    amountCents: cents('amount_cents').notNull(),
    roundedCents: cents('rounded_cents').notNull(),
    roundupCents: cents('roundup_cents').notNull(),
    fixedCents: cents('fixed_cents').notNull(),
    investableCents: cents('investable_cents').notNull(),
    carryInCents: cents('carry_in_cents').notNull(),
    shortfallCents: cents('shortfall_cents').notNull().default(sql`0`),
    fundingBreakdown: jsonb('funding_breakdown'),
    strategySnapshot: jsonb('strategy_snapshot'),
    status: transactionStatus('status').notNull().default('AUTHORIZED'),
    declineReason: declineReason('decline_reason'),
    createdAt: createdAt(),
  },
  (table) => [
    // Scoped by user, so one person's key never touches another's purchase.
    unique('transactions_user_idempotency_key').on(
      table.userId,
      table.idempotencyKey,
    ),
    index('transactions_user_created').on(table.userId, table.createdAt),
  ],
);

export const investmentIntents = pgTable(
  'investment_intents',
  {
    id: id(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    symbol: text('symbol').notNull(),
    market: text('market').notNull(),
    amountCents: cents('amount_cents').notNull(),
    reason: intentReason('reason').notNull(),
    routeNodeId: text('route_node_id'),
    status: intentStatus('status').notNull().default('PENDING'),
    /** Money that bought nothing, and the policy that placed it. */
    residualCents: cents('residual_cents'),
    residualPolicy: jsonb('residual_policy'),
    /** Route that generated the earmark an `EARMARK` intent spends. */
    sourceRouteId: uuid('source_route_id'),
    createdAt: createdAt(),
  },
  (table) => [
    index('investment_intents_transaction').on(table.transactionId),
    index('investment_intents_user_status').on(table.userId, table.status),
  ],
);

export const earmarks = pgTable(
  'earmarks',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    symbol: text('symbol').notNull(),
    market: text('market').notNull(),
    amountCents: cents('amount_cents').notNull(),
    sourceRouteId: uuid('source_route_id').references(() => routes.id, {
      onDelete: 'set null',
    }),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('earmarks_user_symbol').on(table.userId, table.symbol, table.market),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: id(),
    intentId: uuid('intent_id')
      .notNull()
      .references(() => investmentIntents.id),
    iolOrderNumber: bigint('iol_order_number', { mode: 'bigint' }),
    symbol: text('symbol').notNull(),
    market: text('market').notNull(),
    quantity: integer('quantity').notNull(),
    limitPriceCents: cents('limit_price_cents').notNull(),
    filledQuantity: integer('filled_quantity').notNull().default(0),
    avgPriceCents: cents('avg_price_cents'),
    feesCents: cents('fees_cents').notNull().default(sql`0`),
    earmarkCents: cents('earmark_cents').notNull().default(sql`0`),
    status: orderStatus('status').notNull(),
    /**
     * `SENDING` is committed before calling the broker; `UNCONFIRMED` means
     * nobody knows whether it was placed. `null` once the outcome is known.
     */
    sendState: text('send_state', { enum: ['SENDING', 'UNCONFIRMED'] }),
    rawResponse: jsonb('raw_response'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('orders_intent').on(table.intentId),
    // An intent never has two orders working at once.
    uniqueIndex('orders_one_working_per_intent')
      .on(table.intentId)
      .where(
        sql`${table.status} IN ('QUEUED_MARKET_CLOSED', 'SENT', 'PARTIAL')`,
      ),
  ],
);

export const positions = pgTable(
  'positions',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    symbol: text('symbol').notNull(),
    market: text('market').notNull(),
    quantity: integer('quantity').notNull(),
    costBasisCents: cents('cost_basis_cents').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.symbol, table.market] }),
  ],
);

export const chatSessions = pgTable(
  'chat_sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (table) => [index('chat_sessions_user').on(table.userId)],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: id(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => chatSessions.id, { onDelete: 'cascade' }),
    role: chatRole('role').notNull(),
    content: text('content').notNull(),
    routeProposal: jsonb('route_proposal'),
    createdAt: createdAt(),
  },
  (table) => [index('chat_messages_session').on(table.sessionId)],
);

export const mcpToolCalls = pgTable(
  'mcp_tool_calls',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    sessionId: uuid('session_id'),
    tool: text('tool').notNull(),
    input: jsonb('input'),
    output: jsonb('output'),
    durationMs: integer('duration_ms').notNull(),
    error: text('error'),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      columns: [table.sessionId],
      foreignColumns: [chatSessions.id],
    }).onDelete('set null'),
  ],
);

/** A single row for the omnibus account. Tokens are stored encrypted. */
export const iolCredentials = pgTable('iol_credentials', {
  id: integer('id').primaryKey().default(1),
  accessTokenEncrypted: bytea('access_token_encrypted').notNull(),
  refreshTokenEncrypted: bytea('refresh_token_encrypted').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  updatedAt: updatedAt(),
});
