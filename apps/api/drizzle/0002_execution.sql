ALTER TABLE "investment_intents" ADD COLUMN "residual_cents" bigint;--> statement-breakpoint
ALTER TABLE "investment_intents" ADD COLUMN "residual_policy" jsonb;--> statement-breakpoint
ALTER TABLE "investment_intents" ADD COLUMN "source_route_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "earmark_cents" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_one_working_per_intent" ON "orders" USING btree ("intent_id") WHERE "orders"."status" IN ('QUEUED_MARKET_CLOSED', 'SENT', 'PARTIAL');