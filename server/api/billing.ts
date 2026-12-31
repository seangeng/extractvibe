/**
 * Self-serve Stripe billing routes mounted at /api/v1/billing.
 *
 * - GET  /api/v1/billing/status   — Config & user subscription state (safe when Stripe unconfigured)
 * - POST /api/v1/billing/checkout — Create Stripe Checkout session for Starter or Pro
 * - POST /api/v1/billing/portal   — Create Stripe Customer Portal session
 * - POST /api/v1/billing/webhook  — Verified WebCrypto HMAC-SHA256 webhook handler (idempotent)
 */

import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import type { Env } from "../env";
import { resolveAuth } from "../lib/auth-middleware";
import {
  PLAN_SPECS,
  StripeApiError,
  createStripeCheckoutSession,
  createStripeCustomer,
  createStripePortalSession,
  getPriceIdForPlan,
  getStripeConfig,
  isActiveSubscriptionStatus,
  resolvePlanFromPriceId,
  retrieveStripeSubscription,
  verifyStripeWebhookSignature,
  type PaidPlanTier,
  type PlanTier,
  type StripeCheckoutSession,
  type StripeInvoice,
  type StripeSubscription,
  type StripeWebhookEvent,
} from "../lib/stripe";

export const billingRouter = new Hono<{ Bindings: Env }>();

const FREE_CREDITS = 500;
const LIMITED_CREDITS = 25;
const STARTER_CREDITS = 5000;

const CheckoutRequestSchema = z.object({
  plan: z.enum(["starter", "pro"]),
});

interface UserBillingRow {
  id: string;
  email: string;
  name: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  plan_tier: string | null;
  subscription_status: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number | null;
}

interface CreditRow {
  balance: number;
  plan: string;
  monthlyAllowance: number;
  resetAt: string;
}

function getAppOrigin(c: Context<{ Bindings: Env }>): string {
  const configured = c.env.BETTER_AUTH_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return new URL(c.req.url).origin;
}

async function getUserBillingRow(env: Env, userId: string): Promise<UserBillingRow | null> {
  return env.DB.prepare(
    `SELECT id, email, name, stripe_customer_id, stripe_subscription_id, stripe_price_id,
            plan_tier, subscription_status, current_period_end, cancel_at_period_end
     FROM "user" WHERE id = ?`
  )
    .bind(userId)
    .first<UserBillingRow>();
}

async function getUserCreditRow(env: Env, userId: string): Promise<CreditRow | null> {
  return env.DB.prepare(
    `SELECT balance, plan, "monthlyAllowance", "resetAt" FROM credit WHERE "userId" = ?`
  )
    .bind(userId)
    .first<CreditRow>();
}

async function findUserByCustomerOrSubscription(
  env: Env,
  input: { userId?: string | null; customerId?: string | null; subscriptionId?: string | null }
): Promise<UserBillingRow | null> {
  if (input.userId) {
    const byId = await getUserBillingRow(env, input.userId);
    if (byId) return byId;
  }
  if (input.subscriptionId) {
    const bySub = await env.DB.prepare(
      `SELECT id, email, name, stripe_customer_id, stripe_subscription_id, stripe_price_id,
              plan_tier, subscription_status, current_period_end, cancel_at_period_end
       FROM "user" WHERE stripe_subscription_id = ?`
    )
      .bind(input.subscriptionId)
      .first<UserBillingRow>();
    if (bySub) return bySub;
  }
  if (input.customerId) {
    const byCustomer = await env.DB.prepare(
      `SELECT id, email, name, stripe_customer_id, stripe_subscription_id, stripe_price_id,
              plan_tier, subscription_status, current_period_end, cancel_at_period_end
       FROM "user" WHERE stripe_customer_id = ?`
    )
      .bind(input.customerId)
      .first<UserBillingRow>();
    if (byCustomer) return byCustomer;
  }
  return null;
}

function extractSubscriptionPeriodEndIso(sub: StripeSubscription): string | null {
  const unix =
    typeof sub.current_period_end === "number"
      ? sub.current_period_end
      : sub.items?.data?.[0]?.current_period_end;
  if (typeof unix !== "number" || unix <= 0) return null;
  return new Date(unix * 1000).toISOString();
}

function extractSubscriptionPriceId(sub: StripeSubscription): string | null {
  return sub.items?.data?.[0]?.price?.id || null;
}

function normalizePlanTier(raw: string | null | undefined): PlanTier {
  if (raw === "pro" || raw === "starter") return raw;
  return "free";
}

/**
 * Determine a downgraded user's free-tier monthly allowance.
 * Users whose device already claimed free credits (or when FingerprintIQ is off) get 500;
 * secondary accounts on a shared device stay at 25.
 */
async function resolveFreeAllowanceForUser(env: Env, userId: string): Promise<number> {
  if (!env.FINGERPRINTIQ_SECRET_KEY) return FREE_CREDITS;
  const deviceClaim = await env.DB.prepare(
    `SELECT "visitorId" FROM free_credit_device WHERE "userId" = ? LIMIT 1`
  )
    .bind(userId)
    .first<{ visitorId: string }>();
  return deviceClaim ? FREE_CREDITS : LIMITED_CREDITS;
}

/**
 * Synchronize D1 user + credit tables to match a Stripe subscription state.
 * Idempotent: repeating the same webhook with the same plan and billing period
 * preserves the user's current spent balance instead of refilling credits.
 */
async function syncSubscriptionState(
  env: Env,
  user: UserBillingRow,
  update: {
    customerId: string | null;
    subscriptionId: string | null;
    priceId: string | null;
    planTier: PlanTier;
    subscriptionStatus: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  }
): Promise<void> {
  const isPaidActive =
    update.planTier !== "free" && isActiveSubscriptionStatus(update.subscriptionStatus);
  const effectiveTier: PlanTier = isPaidActive ? update.planTier : "free";

  await env.DB.prepare(
    `UPDATE "user"
     SET stripe_customer_id = COALESCE(?, stripe_customer_id),
         stripe_subscription_id = ?,
         stripe_price_id = ?,
         plan_tier = ?,
         subscription_status = ?,
         current_period_end = ?,
         cancel_at_period_end = ?,
         "updatedAt" = datetime('now')
     WHERE id = ?`
  )
    .bind(
      update.customerId,
      update.subscriptionId,
      update.priceId,
      effectiveTier,
      update.subscriptionStatus,
      update.currentPeriodEnd,
      update.cancelAtPeriodEnd ? 1 : 0,
      user.id
    )
    .run();

  const existingCredit = await getUserCreditRow(env, user.id);

  if (effectiveTier === "pro") {
    const resetAt = update.currentPeriodEnd || new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    await env.DB.prepare(
      `INSERT INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
       VALUES (?1, 0, 'pro', 0, ?2)
       ON CONFLICT ("userId") DO UPDATE SET
         plan = 'pro',
         "monthlyAllowance" = 0,
         "resetAt" = ?2`
    )
      .bind(user.id, resetAt)
      .run();
    return;
  }

  if (effectiveTier === "starter") {
    const resetAt = update.currentPeriodEnd || new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    const samePlanAndPeriod =
      existingCredit?.plan === "starter" &&
      Boolean(user.current_period_end) &&
      user.current_period_end === update.currentPeriodEnd;

    const nextBalance = samePlanAndPeriod
      ? existingCredit!.balance
      : STARTER_CREDITS;

    await env.DB.prepare(
      `INSERT INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
       VALUES (?1, ?2, 'starter', ?3, ?4)
       ON CONFLICT ("userId") DO UPDATE SET
         balance = ?2,
         plan = 'starter',
         "monthlyAllowance" = ?3,
         "resetAt" = ?4`
    )
      .bind(user.id, nextBalance, STARTER_CREDITS, resetAt)
      .run();
    return;
  }

  // Downgrade to free
  const freeAllowance = await resolveFreeAllowanceForUser(env, user.id);
  const nextBalance = existingCredit
    ? Math.min(existingCredit.balance, freeAllowance)
    : freeAllowance;

  await env.DB.prepare(
    `INSERT INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
     VALUES (?1, ?2, 'free', ?3, datetime('now', '+1 month'))
     ON CONFLICT ("userId") DO UPDATE SET
       balance = ?2,
       plan = 'free',
       "monthlyAllowance" = ?3`
  )
    .bind(user.id, nextBalance, freeAllowance)
    .run();
}

// ---------------------------------------------------------------------------
// GET /api/v1/billing/status
// ---------------------------------------------------------------------------
billingRouter.get("/status", async (c) => {
  const config = getStripeConfig(c.env);
  const auth = await resolveAuth(c);
  if (auth.userId) c.set("authUserId" as never, auth.userId as never);

  const plans = {
    free: PLAN_SPECS.free,
    starter: {
      ...PLAN_SPECS.starter,
      available: Boolean(config.hasSecretKey && config.starterPriceId),
    },
    pro: {
      ...PLAN_SPECS.pro,
      available: Boolean(config.hasSecretKey && config.proPriceId),
    },
  };

  if (!auth.authenticated || !auth.userId) {
    return c.json({
      enabled: config.enabled,
      authenticated: false,
      plan: "free" as PlanTier,
      subscriptionStatus: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      hasCustomer: false,
      unlimited: false,
      credits: null,
      monthlyAllowance: null,
      plans,
    });
  }

  const [userRow, creditRow] = await Promise.all([
    getUserBillingRow(c.env, auth.userId),
    getUserCreditRow(c.env, auth.userId),
  ]);

  const effectivePlan = normalizePlanTier(creditRow?.plan || userRow?.plan_tier);
  const unlimited = effectivePlan === "pro";

  return c.json({
    enabled: config.enabled,
    authenticated: true,
    plan: effectivePlan,
    subscriptionStatus: userRow?.subscription_status ?? null,
    currentPeriodEnd: userRow?.current_period_end ?? null,
    cancelAtPeriodEnd: Boolean(userRow?.cancel_at_period_end),
    hasCustomer: Boolean(userRow?.stripe_customer_id),
    unlimited,
    credits: unlimited ? null : (creditRow?.balance ?? null),
    monthlyAllowance: unlimited ? null : (creditRow?.monthlyAllowance ?? null),
    plans,
  });
});

// ---------------------------------------------------------------------------
// POST /api/v1/billing/checkout
// ---------------------------------------------------------------------------
billingRouter.post("/checkout", async (c) => {
  const auth = await resolveAuth(c);
  if (!auth.authenticated || !auth.userId) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  c.set("authUserId" as never, auth.userId as never);

  if (auth.viaApiKey) {
    return c.json({ error: "Sign in through the browser to manage billing." }, 403);
  }

  const config = getStripeConfig(c.env);
  if (!config.enabled || !c.env.STRIPE_SECRET_KEY) {
    return c.json({ error: "Self-serve billing is not enabled on this deployment yet." }, 503);
  }

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = CheckoutRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid plan. Choose 'starter' or 'pro'." }, 400);
  }

  const plan: PaidPlanTier = parsed.data.plan;
  const priceId = getPriceIdForPlan(c.env, plan);
  if (!priceId) {
    return c.json({ error: `The ${plan} plan is not configured for checkout yet.` }, 503);
  }

  const user = await getUserBillingRow(c.env, auth.userId);
  if (!user) {
    return c.json({ error: "User account not found." }, 404);
  }

  // Prevent creating duplicate active subscriptions — direct existing subscribers to Portal
  if (
    user.stripe_customer_id &&
    user.stripe_subscription_id &&
    isActiveSubscriptionStatus(user.subscription_status)
  ) {
    return c.json(
      {
        error: "You already have an active subscription. Use the Billing Portal to switch plans or manage billing.",
        code: "ALREADY_SUBSCRIBED",
      },
      409
    );
  }

  try {
    let customerId = user.stripe_customer_id;
    if (!customerId) {
      const customer = await createStripeCustomer(c.env.STRIPE_SECRET_KEY, {
        email: user.email,
        name: user.name,
        userId: user.id,
      });
      customerId = customer.id;
      await c.env.DB.prepare(
        `UPDATE "user" SET stripe_customer_id = ?, "updatedAt" = datetime('now') WHERE id = ?`
      )
        .bind(customerId, user.id)
        .run();
    }

    const origin = getAppOrigin(c);
    const session = await createStripeCheckoutSession(c.env.STRIPE_SECRET_KEY, {
      customerId,
      priceId,
      userId: user.id,
      plan,
      successUrl: `${origin}/dashboard/usage?checkout=success&plan=${plan}`,
      cancelUrl: `${origin}/pricing?checkout=canceled`,
    });

    if (!session.url) {
      return c.json({ error: "Stripe did not return a checkout URL." }, 502);
    }

    return c.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    const message =
      err instanceof StripeApiError ? err.message : "Could not start Stripe Checkout.";
    return c.json({ error: message }, 502);
  }
});

// ---------------------------------------------------------------------------
// POST /api/v1/billing/portal
// ---------------------------------------------------------------------------
billingRouter.post("/portal", async (c) => {
  const auth = await resolveAuth(c);
  if (!auth.authenticated || !auth.userId) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  c.set("authUserId" as never, auth.userId as never);

  if (auth.viaApiKey) {
    return c.json({ error: "Sign in through the browser to manage billing." }, 403);
  }

  const config = getStripeConfig(c.env);
  if (!config.enabled || !c.env.STRIPE_SECRET_KEY) {
    return c.json({ error: "Self-serve billing is not enabled on this deployment yet." }, 503);
  }

  const user = await getUserBillingRow(c.env, auth.userId);
  if (!user?.stripe_customer_id) {
    return c.json(
      { error: "No Stripe billing profile exists for this account yet. Choose a paid plan first." },
      400
    );
  }

  try {
    const origin = getAppOrigin(c);
    const portal = await createStripePortalSession(c.env.STRIPE_SECRET_KEY, {
      customerId: user.stripe_customer_id,
      returnUrl: `${origin}/dashboard/usage`,
      configurationId: c.env.STRIPE_PORTAL_CONFIGURATION_ID?.trim() || undefined,
    });
    return c.json({ url: portal.url });
  } catch (err) {
    const message =
      err instanceof StripeApiError ? err.message : "Could not open Stripe Billing Portal.";
    return c.json({ error: message }, 502);
  }
});

// ---------------------------------------------------------------------------
// POST /api/v1/billing/webhook
// ---------------------------------------------------------------------------
billingRouter.post("/webhook", async (c) => {
  const webhookSecret = c.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return c.json({ error: "Webhook secret is not configured." }, 503);
  }

  const rawBody = await c.req.text();
  const signatureHeader = c.req.header("stripe-signature");

  const verification = await verifyStripeWebhookSignature(
    rawBody,
    signatureHeader,
    webhookSecret
  );
  if (!verification.valid) {
    return c.json({ error: verification.reason || "Invalid signature" }, 400);
  }

  let event: StripeWebhookEvent;
  try {
    event = JSON.parse(rawBody) as StripeWebhookEvent;
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  if (!event.id || !event.type || !event.data?.object) {
    return c.json({ error: "Malformed Stripe event" }, 400);
  }

  // Idempotency check
  const alreadyProcessed = await c.env.DB.prepare(
    `SELECT id FROM stripe_webhook_event WHERE id = ?`
  )
    .bind(event.id)
    .first<{ id: string }>();

  if (alreadyProcessed) {
    return c.json({ received: true, duplicate: true });
  }

  try {
    await processWebhookEvent(c.env, event);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "Webhook processing failed" },
      500
    );
  }

  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO stripe_webhook_event (id, type, "processedAt") VALUES (?, ?, datetime('now'))`
  )
    .bind(event.id, event.type)
    .run();

  return c.json({ received: true });
});

async function processWebhookEvent(env: Env, event: StripeWebhookEvent): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as unknown as StripeCheckoutSession;
      const customerId = typeof session.customer === "string" ? session.customer : null;
      const subscriptionId =
        typeof session.subscription === "string" ? session.subscription : null;
      const userId = session.client_reference_id || session.metadata?.userId || null;

      const user = await findUserByCustomerOrSubscription(env, {
        userId,
        customerId,
        subscriptionId,
      });
      if (!user) return;

      // Prefer fetching live subscription details when STRIPE_SECRET_KEY + subscriptionId are available
      let priceId: string | null = null;
      let status: string = "active";
      let currentPeriodEnd: string | null = null;
      let cancelAtPeriodEnd = false;
      let planTier: PlanTier = normalizePlanTier(session.metadata?.plan_tier);

      if (subscriptionId && env.STRIPE_SECRET_KEY) {
        try {
          const sub = await retrieveStripeSubscription(env.STRIPE_SECRET_KEY, subscriptionId);
          priceId = extractSubscriptionPriceId(sub);
          status = sub.status || "active";
          currentPeriodEnd = extractSubscriptionPeriodEndIso(sub);
          cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);
          planTier =
            resolvePlanFromPriceId(env, priceId) ||
            normalizePlanTier(sub.metadata?.plan_tier || session.metadata?.plan_tier);
        } catch {
          // Fall back to session metadata if subscription fetch fails transiently
        }
      }

      if (!priceId && planTier !== "free") {
        priceId = getPriceIdForPlan(env, planTier);
      }

      await syncSubscriptionState(env, user, {
        customerId,
        subscriptionId,
        priceId,
        planTier,
        subscriptionStatus: status,
        currentPeriodEnd,
        cancelAtPeriodEnd,
      });
      return;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const sub = event.data.object as unknown as StripeSubscription;
      const customerId = typeof sub.customer === "string" ? sub.customer : null;
      const priceId = extractSubscriptionPriceId(sub);
      const user = await findUserByCustomerOrSubscription(env, {
        userId: sub.metadata?.userId,
        customerId,
        subscriptionId: sub.id,
      });
      if (!user) return;

      const resolvedTier =
        resolvePlanFromPriceId(env, priceId) ||
        normalizePlanTier(sub.metadata?.plan_tier || user.plan_tier);

      await syncSubscriptionState(env, user, {
        customerId,
        subscriptionId: sub.id,
        priceId,
        planTier: resolvedTier,
        subscriptionStatus: sub.status,
        currentPeriodEnd: extractSubscriptionPeriodEndIso(sub),
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      });
      return;
    }

    case "customer.subscription.deleted": {
      const sub = event.data.object as unknown as StripeSubscription;
      const customerId = typeof sub.customer === "string" ? sub.customer : null;
      const user = await findUserByCustomerOrSubscription(env, {
        userId: sub.metadata?.userId,
        customerId,
        subscriptionId: sub.id,
      });
      if (!user) return;

      await syncSubscriptionState(env, user, {
        customerId,
        subscriptionId: null,
        priceId: null,
        planTier: "free",
        subscriptionStatus: "canceled",
        currentPeriodEnd: extractSubscriptionPeriodEndIso(sub),
        cancelAtPeriodEnd: false,
      });
      return;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as unknown as StripeInvoice;
      const customerId = typeof invoice.customer === "string" ? invoice.customer : null;
      const subscriptionId =
        typeof invoice.subscription === "string" ? invoice.subscription : null;
      const user = await findUserByCustomerOrSubscription(env, {
        customerId,
        subscriptionId,
      });
      if (!user) return;

      await env.DB.prepare(
        `UPDATE "user"
         SET subscription_status = 'past_due',
             "updatedAt" = datetime('now')
         WHERE id = ?`
      )
        .bind(user.id)
        .run();
      return;
    }

    default:
      // Unhandled Stripe event types are acknowledged cleanly with 200
      return;
  }
}
