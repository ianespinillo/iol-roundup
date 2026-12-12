CREATE TYPE "public"."account_type" AS ENUM('SPENDABLE', 'INVESTABLE', 'RESERVED', 'CARRY_OVER', 'EARMARKED', 'FUNDING', 'MERCHANT', 'MARKET', 'FEES');--> statement-breakpoint
CREATE TYPE "public"."card_status" AS ENUM('ACTIVE', 'FROZEN', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."chat_role" AS ENUM('user', 'assistant', 'tool');--> statement-breakpoint
CREATE TYPE "public"."decline_reason" AS ENUM('INSUFFICIENT_FUNDS', 'CARD_FROZEN', 'CARD_CANCELLED', 'DAILY_LIMIT');--> statement-breakpoint
CREATE TYPE "public"."destination_mode" AS ENUM('MERCHANT_FIRST', 'ROUTE_ONLY', 'MERCHANT_PERCENT');--> statement-breakpoint
CREATE TYPE "public"."instrument_type" AS ENUM('CEDEAR', 'ACCION', 'ETF', 'FCI');--> statement-breakpoint
CREATE TYPE "public"."intent_reason" AS ENUM('MERCHANT', 'ROUTE_NODE', 'DEFAULT_ETF', 'EARMARK');--> statement-breakpoint
CREATE TYPE "public"."intent_status" AS ENUM('PENDING', 'ORDERED', 'RESIDUAL', 'DONE', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."ledger_ref_type" AS ENUM('TOP_UP', 'PURCHASE', 'ORDER', 'ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('QUEUED_MARKET_CLOSED', 'SENT', 'PARTIAL', 'FILLED', 'REJECTED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."rounding_level" AS ENUM('NONE', 'PESO', 'DECENA', 'CENTENA', 'MIL');--> statement-breakpoint
CREATE TYPE "public"."route_source" AS ENUM('CHAT', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."route_status" AS ENUM('DRAFT', 'SAVED');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('AUTHORIZED', 'ROUNDED', 'ALLOCATED', 'EXECUTING', 'SETTLED', 'PARTIALLY_SETTLED', 'FAILED', 'INVESTMENT_CANCELLED', 'DECLINED');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('USER', 'ADMIN');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('PENDING', 'ACTIVE', 'BLOCKED');--> statement-breakpoint
CREATE TABLE "cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"pan_encrypted" "bytea" NOT NULL,
	"last4" char(4) NOT NULL,
	"bin" char(6) NOT NULL,
	"expiry_month" integer NOT NULL,
	"expiry_year" integer NOT NULL,
	"cvv_hash" text NOT NULL,
	"status" "card_status" DEFAULT 'ACTIVE' NOT NULL,
	"daily_limit_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cards_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"role" "chat_role" NOT NULL,
	"content" text NOT NULL,
	"route_proposal" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "earmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"market" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"source_route_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "earmarks_user_symbol" UNIQUE("user_id","symbol","market")
);
--> statement-breakpoint
CREATE TABLE "investment_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"market" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"reason" "intent_reason" NOT NULL,
	"route_node_id" text,
	"status" "intent_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "iol_credentials" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"access_token_encrypted" "bytea" NOT NULL,
	"refresh_token_encrypted" "bytea" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journal_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"ref_type" "ledger_ref_type" NOT NULL,
	"ref_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_tool_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid,
	"tool" text NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"duration_ms" integer NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "merchant_instruments" (
	"merchant_id" uuid PRIMARY KEY NOT NULL,
	"symbol" text NOT NULL,
	"market" text NOT NULL,
	"instrument_type" "instrument_type" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "merchants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"mcc" char(4) NOT NULL,
	"logo_url" text,
	CONSTRAINT "merchants_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_id" uuid NOT NULL,
	"iol_order_number" bigint,
	"symbol" text NOT NULL,
	"market" text NOT NULL,
	"quantity" integer NOT NULL,
	"limit_price_cents" bigint NOT NULL,
	"filled_quantity" integer DEFAULT 0 NOT NULL,
	"avg_price_cents" bigint,
	"fees_cents" bigint DEFAULT 0 NOT NULL,
	"status" "order_status" NOT NULL,
	"raw_response" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"market" text NOT NULL,
	"quantity" integer NOT NULL,
	"cost_basis_cents" bigint NOT NULL,
	CONSTRAINT "positions_user_id_symbol_market_pk" PRIMARY KEY("user_id","symbol","market")
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"source" "route_source" NOT NULL,
	"status" "route_status" NOT NULL,
	"graph" jsonb NOT NULL,
	"residual" jsonb NOT NULL,
	"canvas_state" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strategies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"rounding_level" "rounding_level" NOT NULL,
	"fixed_amount_cents" bigint NOT NULL,
	"destination_mode" "destination_mode" NOT NULL,
	"merchant_percent" integer NOT NULL,
	"fallback_residual" jsonb NOT NULL,
	"default_symbol" text NOT NULL,
	"active_route_id" uuid,
	CONSTRAINT "strategies_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"rounded_cents" bigint NOT NULL,
	"roundup_cents" bigint NOT NULL,
	"fixed_cents" bigint NOT NULL,
	"investable_cents" bigint NOT NULL,
	"carry_in_cents" bigint NOT NULL,
	"shortfall_cents" bigint DEFAULT 0 NOT NULL,
	"funding_breakdown" jsonb,
	"strategy_snapshot" jsonb,
	"status" "transaction_status" DEFAULT 'AUTHORIZED' NOT NULL,
	"decline_reason" "decline_reason",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_user_idempotency_key" UNIQUE("user_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dni_hash" text NOT NULL,
	"dni_encrypted" "bytea" NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"birth_date" date NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"status" "user_status" DEFAULT 'PENDING' NOT NULL,
	"role" "user_role" DEFAULT 'USER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_dni_hash_unique" UNIQUE("dni_hash"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "wallet_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"type" "account_type" NOT NULL,
	CONSTRAINT "wallet_accounts_user_type" UNIQUE NULLS NOT DISTINCT("user_id","type"),
	CONSTRAINT "wallet_accounts_owner" CHECK (("wallet_accounts"."user_id" IS NULL) = ("wallet_accounts"."type" IN ('FUNDING', 'MERCHANT', 'MARKET', 'FEES')))
);
--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_session_id_chat_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."chat_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_sessions" ADD CONSTRAINT "chat_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earmarks" ADD CONSTRAINT "earmarks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "earmarks" ADD CONSTRAINT "earmarks_source_route_id_routes_id_fk" FOREIGN KEY ("source_route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_intents" ADD CONSTRAINT "investment_intents_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_intents" ADD CONSTRAINT "investment_intents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_account_id_wallet_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_tool_calls" ADD CONSTRAINT "mcp_tool_calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_tool_calls" ADD CONSTRAINT "mcp_tool_calls_session_id_chat_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."chat_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_instruments" ADD CONSTRAINT "merchant_instruments_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_intent_id_investment_intents_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."investment_intents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_active_route_id_routes_id_fk" FOREIGN KEY ("active_route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_accounts" ADD CONSTRAINT "wallet_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cards_one_live_per_user" ON "cards" USING btree ("user_id") WHERE "cards"."status" <> 'CANCELLED';--> statement-breakpoint
CREATE INDEX "chat_messages_session" ON "chat_messages" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "chat_sessions_user" ON "chat_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "investment_intents_transaction" ON "investment_intents" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "investment_intents_user_status" ON "investment_intents" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "ledger_entries_account" ON "ledger_entries" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_journal" ON "ledger_entries" USING btree ("journal_id");--> statement-breakpoint
CREATE INDEX "orders_intent" ON "orders" USING btree ("intent_id");--> statement-breakpoint
CREATE INDEX "routes_user" ON "routes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "transactions_user_created" ON "transactions" USING btree ("user_id","created_at");