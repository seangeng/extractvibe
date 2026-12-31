-- Stripe self-serve billing state on user + webhook event idempotency log.
-- Apply remotely with:
--   npx wrangler d1 execute extractvibe-db --remote --file=server/db/migrations/0005_stripe_billing.sql

ALTER TABLE "user" ADD COLUMN "stripe_customer_id" TEXT;
ALTER TABLE "user" ADD COLUMN "stripe_subscription_id" TEXT;
ALTER TABLE "user" ADD COLUMN "stripe_price_id" TEXT;
ALTER TABLE "user" ADD COLUMN "plan_tier" TEXT NOT NULL DEFAULT 'free';
ALTER TABLE "user" ADD COLUMN "subscription_status" TEXT;
ALTER TABLE "user" ADD COLUMN "current_period_end" TEXT;
ALTER TABLE "user" ADD COLUMN "cancel_at_period_end" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_stripe_customer
    ON "user"("stripe_customer_id")
    WHERE "stripe_customer_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_stripe_subscription
    ON "user"("stripe_subscription_id")
    WHERE "stripe_subscription_id" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "stripe_webhook_event" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "type" TEXT NOT NULL,
    "processedAt" TEXT NOT NULL DEFAULT (datetime('now'))
);
