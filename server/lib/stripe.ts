/**
 * Pure Web-Standard Stripe client and webhook verifier for Cloudflare Workers.
 * Uses native fetch and WebCrypto HMAC-SHA256 with zero Node SDK dependencies.
 */

import type { Env } from "../env";
import { hmacSha256Hex } from "./crypto";

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;

export type PaidPlanTier = "starter" | "pro";
export type PlanTier = "free" | PaidPlanTier;

export interface PlanSpec {
  tier: PlanTier;
  name: string;
  priceMonthlyUsd: number;
  monthlyAllowance: number | null; // null means unlimited
  unlimited: boolean;
}

export const PLAN_SPECS: Record<PlanTier, PlanSpec> = {
  free: {
    tier: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    monthlyAllowance: 500,
    unlimited: false,
  },
  starter: {
    tier: "starter",
    name: "Starter",
    priceMonthlyUsd: 19,
    monthlyAllowance: 5000,
    unlimited: false,
  },
  pro: {
    tier: "pro",
    name: "Pro",
    priceMonthlyUsd: 49,
    monthlyAllowance: null,
    unlimited: true,
  },
};

export interface StripeConfigStatus {
  enabled: boolean;
  hasSecretKey: boolean;
  hasWebhookSecret: boolean;
  starterPriceId: string | null;
  proPriceId: string | null;
}

export function getStripeConfig(env: Env): StripeConfigStatus {
  const hasSecretKey = Boolean(env.STRIPE_SECRET_KEY?.trim());
  const hasWebhookSecret = Boolean(env.STRIPE_WEBHOOK_SECRET?.trim());
  const starterPriceId = env.STRIPE_PRICE_STARTER?.trim() || null;
  const proPriceId = env.STRIPE_PRICE_PRO?.trim() || null;
  const enabled = hasSecretKey && Boolean(starterPriceId || proPriceId);
  return {
    enabled,
    hasSecretKey,
    hasWebhookSecret,
    starterPriceId,
    proPriceId,
  };
}

export function getPriceIdForPlan(env: Env, plan: PaidPlanTier): string | null {
  if (plan === "starter") return env.STRIPE_PRICE_STARTER?.trim() || null;
  if (plan === "pro") return env.STRIPE_PRICE_PRO?.trim() || null;
  return null;
}

export function resolvePlanFromPriceId(env: Env, priceId: string | null | undefined): PaidPlanTier | null {
  if (!priceId) return null;
  if (env.STRIPE_PRICE_PRO && priceId === env.STRIPE_PRICE_PRO.trim()) return "pro";
  if (env.STRIPE_PRICE_STARTER && priceId === env.STRIPE_PRICE_STARTER.trim()) return "starter";
  return null;
}

export function isActiveSubscriptionStatus(status: string | null | undefined): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}

export class StripeApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "StripeApiError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Flatten nested plain objects / arrays into Stripe's form-encoded bracket keys.
 */
export function toStripeFormBody(params: Record<string, unknown>): string {
  const search = new URLSearchParams();

  function append(prefix: string, value: unknown): void {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      value.forEach((item, index) => append(`${prefix}[${index}]`, item));
      return;
    }
    if (typeof value === "object") {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        append(`${prefix}[${k}]`, v);
      }
      return;
    }
    search.append(prefix, String(value));
  }

  for (const [key, value] of Object.entries(params)) {
    append(key, value);
  }

  return search.toString();
}

export async function stripeRequest<T>(
  secretKey: string,
  method: "GET" | "POST" | "DELETE",
  path: string,
  params?: Record<string, unknown>
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
  };

  let url = `${STRIPE_API_BASE}${path}`;
  let body: string | undefined;

  if (params) {
    const encoded = toStripeFormBody(params);
    if (method === "GET") {
      url = encoded ? `${url}?${encoded}` : url;
    } else {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = encoded;
    }
  }

  const res = await fetch(url, { method, headers, body });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    // Non-JSON error response
  }

  if (!res.ok) {
    const errObj = parsed.error as { message?: string; code?: string } | undefined;
    throw new StripeApiError(
      errObj?.message || `Stripe request failed with status ${res.status}`,
      res.status,
      errObj?.code
    );
  }

  return parsed as T;
}

export interface StripeCustomer {
  id: string;
  email?: string | null;
  metadata?: Record<string, string>;
}

export interface StripeCheckoutSession {
  id: string;
  url: string | null;
  customer?: string | null;
  subscription?: string | null;
  client_reference_id?: string | null;
  payment_status?: string;
  status?: string;
  metadata?: Record<string, string>;
}

export interface StripePortalSession {
  id: string;
  url: string;
}

export interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  metadata?: Record<string, string>;
  items?: {
    data?: Array<{
      price?: { id?: string };
      current_period_end?: number;
    }>;
  };
}

export interface StripeInvoice {
  id: string;
  customer?: string | null;
  subscription?: string | null;
  status?: string;
}

export interface StripeWebhookEvent {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

export async function createStripeCustomer(
  secretKey: string,
  input: { email: string; name?: string | null; userId: string }
): Promise<StripeCustomer> {
  return stripeRequest<StripeCustomer>(secretKey, "POST", "/customers", {
    email: input.email,
    name: input.name || undefined,
    metadata: { userId: input.userId },
  });
}

export async function createStripeCheckoutSession(
  secretKey: string,
  input: {
    customerId: string;
    priceId: string;
    userId: string;
    plan: PaidPlanTier;
    successUrl: string;
    cancelUrl: string;
  }
): Promise<StripeCheckoutSession> {
  return stripeRequest<StripeCheckoutSession>(secretKey, "POST", "/checkout/sessions", {
    mode: "subscription",
    customer: input.customerId,
    client_reference_id: input.userId,
    allow_promotion_codes: true,
    line_items: [{ price: input.priceId, quantity: 1 }],
    metadata: {
      userId: input.userId,
      plan_tier: input.plan,
    },
    subscription_data: {
      metadata: {
        userId: input.userId,
        plan_tier: input.plan,
      },
    },
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  });
}

export async function createStripePortalSession(
  secretKey: string,
  input: {
    customerId: string;
    returnUrl: string;
    configurationId?: string;
  }
): Promise<StripePortalSession> {
  return stripeRequest<StripePortalSession>(secretKey, "POST", "/billing_portal/sessions", {
    customer: input.customerId,
    return_url: input.returnUrl,
    configuration: input.configurationId || undefined,
  });
}

export async function retrieveStripeSubscription(
  secretKey: string,
  subscriptionId: string
): Promise<StripeSubscription> {
  return stripeRequest<StripeSubscription>(
    secretKey,
    "GET",
    `/subscriptions/${encodeURIComponent(subscriptionId)}`
  );
}

/**
 * Constant-time hex string comparison to prevent signature timing leaks.
 */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verify a Stripe-Signature webhook header using WebCrypto HMAC-SHA256.
 * Rejects missing headers, malformed signatures, and expired timestamps.
 */
export async function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  webhookSecret: string,
  options?: { toleranceSeconds?: number; nowSeconds?: number }
): Promise<{ valid: boolean; reason?: string }> {
  if (!signatureHeader) {
    return { valid: false, reason: "Missing Stripe-Signature header" };
  }

  const parts = signatureHeader.split(",").map((part) => part.trim());
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === "t") {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) timestamp = parsed;
    } else if (key === "v1" && /^[0-9a-f]{64}$/i.test(val)) {
      signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header" };
  }

  const tolerance = options?.toleranceSeconds ?? DEFAULT_WEBHOOK_TOLERANCE_SECONDS;
  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > tolerance) {
    return { valid: false, reason: "Webhook timestamp outside tolerance" };
  }

  const expected = await hmacSha256Hex(webhookSecret, `${timestamp}.${rawBody}`);
  const matched = signatures.some((sig) => timingSafeEqualHex(sig, expected));

  if (!matched) {
    return { valid: false, reason: "Invalid webhook signature" };
  }

  return { valid: true };
}
