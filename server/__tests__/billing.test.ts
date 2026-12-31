import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { hmacSha256Hex } from "../lib/crypto";
import { toStripeFormBody, verifyStripeWebhookSignature } from "../lib/stripe";
import worker from "../../workers/app";

vi.mock("../workflows/extract-brand", () => ({ ExtractBrandWorkflow: class {} }));
vi.mock("../durable-objects/job-progress", () => ({ JobProgressDO: class {} }));
vi.mock("@fingerprintiq/server/hono", () => ({
  sentinel: () => (_: unknown, next: () => Promise<void>) => next(),
}));

const BASE = "https://extractvibe.com";
const MIGRATIONS = new URL("../db/migrations/", import.meta.url);
const WEBHOOK_SECRET = "whsec_test_extractvibe_billing_secret";

let mf: Miniflare;
let env: Env;
let userCounter = 0;

interface StripeMockCall {
  method: string;
  url: string;
  body: string;
}

let stripeCalls: StripeMockCall[] = [];
let nextCustomerId = 1;
let mockSubscriptionOverride: Record<string, unknown> | null = null;

async function signWebhook(rawBody: string, secret = WEBHOOK_SECRET, timestamp?: number) {
  const ts = timestamp ?? Math.floor(Date.now() / 1000);
  const sig = await hmacSha256Hex(secret, `${ts}.${rawBody}`);
  return `t=${ts},v1=${sig}`;
}

async function call(
  path: string,
  headers: Record<string, string> = {},
  body?: unknown,
  method = body === undefined ? "GET" : "POST"
) {
  const waiting: Promise<unknown>[] = [];
  const rawBody =
    body === undefined
      ? undefined
      : typeof body === "string"
        ? body
        : JSON.stringify(body);
  const response = await worker.fetch(
    new Request(BASE + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: rawBody,
    }),
    env,
    {
      waitUntil: (promise: Promise<unknown>) => void waiting.push(promise),
      passThroughOnException() {},
      props: {},
    } as unknown as ExecutionContext
  );
  await Promise.all(waiting);
  return response;
}

async function signUp(ip = `198.51.100.${++userCounter}`) {
  const n = ++userCounter;
  const response = await call(
    "/api/auth/sign-up/email",
    { "cf-connecting-ip": ip, Origin: BASE },
    { name: `User ${n}`, email: `billing${n}@example.com`, password: "correct horse battery" }
  );
  const { user } = (await response.json()) as { user: { id: string; email: string } };
  return {
    id: user.id,
    email: user.email,
    headers: { Cookie: response.headers.get("set-cookie")!.split(";")[0] },
  };
}

async function migrateAll() {
  const files = readdirSync(MIGRATIONS).sort();
  for (const file of files) {
    const sql = readFileSync(new URL(file, MIGRATIONS), "utf8").replace(/--.*$/gm, "");
    for (const statement of sql.split(";").filter((part) => part.trim())) {
      await env.DB.prepare(statement).run();
    }
  }
}

beforeAll(async () => {
  mf = new Miniflare({
    modules: true,
    script: "export default {}",
    d1Databases: ["DB"],
    kvNamespaces: ["CACHE"],
  });
  env = {
    DB: await mf.getD1Database("DB"),
    CACHE: await mf.getKVNamespace("CACHE"),
    EXTRACT_BRAND: { create: async ({ id }: { id: string }) => ({ id }) },
    BETTER_AUTH_SECRET: "a-secret-of-at-least-32-characters",
    BETTER_AUTH_URL: BASE,
    ADMIN_USER_IDS: "",
  } as unknown as Env;
  await migrateAll();
}, 60_000);

afterAll(() => mf.dispose());

beforeEach(() => {
  stripeCalls = [];
  mockSubscriptionOverride = null;
  env.STRIPE_SECRET_KEY = "sk_test_extractvibe";
  env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  env.STRIPE_PRICE_STARTER = "price_starter_19";
  env.STRIPE_PRICE_PRO = "price_pro_49";
  env.FINGERPRINTIQ_SECRET_KEY = undefined;

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method || "GET";
      const body = typeof init?.body === "string" ? init.body : "";
      stripeCalls.push({ method, url, body });

      if (url === "https://api.stripe.com/v1/customers" && method === "POST") {
        const id = `cus_test_${nextCustomerId++}`;
        return Response.json({ id, email: "test@example.com" });
      }
      if (url === "https://api.stripe.com/v1/checkout/sessions" && method === "POST") {
        return Response.json({
          id: "cs_test_123",
          url: "https://checkout.stripe.com/c/pay/cs_test_123",
        });
      }
      if (url === "https://api.stripe.com/v1/billing_portal/sessions" && method === "POST") {
        return Response.json({
          id: "bps_test_123",
          url: "https://billing.stripe.com/p/session/bps_test_123",
        });
      }
      if (url.startsWith("https://api.stripe.com/v1/subscriptions/") && method === "GET") {
        return Response.json(
          mockSubscriptionOverride ?? {
            id: "sub_test_starter",
            customer: "cus_test_1",
            status: "active",
            cancel_at_period_end: false,
            current_period_end: 1800000000,
            items: { data: [{ price: { id: "price_starter_19" } }] },
          }
        );
      }
      return new Response("Not Found", { status: 404 });
    })
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Stripe helpers & webhook signature verification", () => {
  it("encodes nested Stripe form parameters", () => {
    const encoded = toStripeFormBody({
      mode: "subscription",
      line_items: [{ price: "price_123", quantity: 1 }],
      metadata: { userId: "u_1" },
    });
    expect(encoded).toContain("mode=subscription");
    expect(encoded).toContain("line_items%5B0%5D%5Bprice%5D=price_123");
    expect(encoded).toContain("metadata%5BuserId%5D=u_1");
  });

  it("verifies valid HMAC-SHA256 signatures and rejects invalid or expired ones", async () => {
    const payload = JSON.stringify({ id: "evt_1", type: "ping" });
    const now = 1767200000;
    const validHeader = await signWebhook(payload, WEBHOOK_SECRET, now);

    expect(
      await verifyStripeWebhookSignature(payload, validHeader, WEBHOOK_SECRET, { nowSeconds: now })
    ).toEqual({ valid: true });

    // Supports rotated dual v1 signatures
    const dualHeader = `t=${now},v1=${"0".repeat(64)},${validHeader.split(",")[1]}`;
    expect(
      await verifyStripeWebhookSignature(payload, dualHeader, WEBHOOK_SECRET, { nowSeconds: now })
    ).toEqual({ valid: true });

    // Rejects tampered payload
    expect(
      (
        await verifyStripeWebhookSignature(payload + " ", validHeader, WEBHOOK_SECRET, {
          nowSeconds: now,
        })
      ).valid
    ).toBe(false);

    // Rejects expired timestamp
    expect(
      (
        await verifyStripeWebhookSignature(payload, validHeader, WEBHOOK_SECRET, {
          nowSeconds: now + 600,
        })
      ).valid
    ).toBe(false);

    // Rejects missing header
    expect(
      (await verifyStripeWebhookSignature(payload, null, WEBHOOK_SECRET)).valid
    ).toBe(false);
  });
});

describe("GET /api/v1/billing/status", () => {
  it("reports enabled: false gracefully when Stripe env vars are absent", async () => {
    env.STRIPE_SECRET_KEY = undefined;
    env.STRIPE_PRICE_STARTER = undefined;
    env.STRIPE_PRICE_PRO = undefined;

    const res = await call("/api/v1/billing/status");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.enabled).toBe(false);
    expect(body.authenticated).toBe(false);
    expect(body.plan).toBe("free");
  });

  it("reports enabled: true with plan specs when Stripe env vars are configured", async () => {
    const user = await signUp();
    const res = await call("/api/v1/billing/status", user.headers);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      enabled: boolean;
      authenticated: boolean;
      plan: string;
      plans: { starter: { available: boolean; priceMonthlyUsd: number }; pro: { available: boolean; unlimited: boolean } };
    };
    expect(body.enabled).toBe(true);
    expect(body.authenticated).toBe(true);
    expect(body.plan).toBe("free");
    expect(body.plans.starter.available).toBe(true);
    expect(body.plans.starter.priceMonthlyUsd).toBe(19);
    expect(body.plans.pro.available).toBe(true);
    expect(body.plans.pro.unlimited).toBe(true);
  });
});

describe("POST /api/v1/billing/checkout and /portal", () => {
  it("requires authentication and blocks unconfigured billing with 503", async () => {
    expect((await call("/api/v1/billing/checkout", {}, { plan: "starter" })).status).toBe(401);
    expect((await call("/api/v1/billing/portal", {}, {})).status).toBe(401);

    const user = await signUp();
    env.STRIPE_SECRET_KEY = undefined;
    expect(
      (await call("/api/v1/billing/checkout", user.headers, { plan: "starter" })).status
    ).toBe(503);
  });

  it("creates and reuses Stripe customer, returns Checkout URL and Portal URL", async () => {
    const user = await signUp();

    const first = await call("/api/v1/billing/checkout", user.headers, { plan: "starter" });
    expect(first.status).toBe(200);
    const firstData = (await first.json()) as { url: string; sessionId: string };
    expect(firstData.url).toContain("checkout.stripe.com");
    expect(stripeCalls.filter((c) => c.url.endsWith("/customers"))).toHaveLength(1);
    expect(stripeCalls[1].body).toContain("price_starter_19");

    // Second checkout reuses saved customer ID
    const second = await call("/api/v1/billing/checkout", user.headers, { plan: "pro" });
    expect(second.status).toBe(200);
    expect(stripeCalls.filter((c) => c.url.endsWith("/customers"))).toHaveLength(1);
    expect(stripeCalls[stripeCalls.length - 1].body).toContain("price_pro_49");

    // Portal works once customer exists
    const portalRes = await call("/api/v1/billing/portal", user.headers, {});
    expect(portalRes.status).toBe(200);
    expect(((await portalRes.json()) as { url: string }).url).toContain("billing.stripe.com");
  });

  it("rejects portal when user has no Stripe customer yet", async () => {
    const user = await signUp();
    const res = await call("/api/v1/billing/portal", user.headers, {});
    expect(res.status).toBe(400);
  });
});

describe("POST /api/v1/billing/webhook & paid quota enforcement", () => {
  it("rejects missing or invalid Stripe-Signature headers", async () => {
    const res = await call(
      "/api/v1/billing/webhook",
      { "Stripe-Signature": "t=123,v1=deadbeef" },
      JSON.stringify({ id: "evt_bad", type: "checkout.session.completed", data: { object: {} } })
    );
    expect(res.status).toBe(400);
  });

  it("handles full subscription lifecycle idempotently and enforces paid quotas + 402 upgradeUrl", async () => {
    const user = await signUp();

    // 1. Exhaust free credits -> 402 with upgradeUrl
    await env.DB.prepare(
      `INSERT OR REPLACE INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
       VALUES (?, 0, 'free', 500, datetime('now', '+1 month'))`
    )
      .bind(user.id)
      .run();

    const blockedRes = await call("/api/extract", user.headers, { url: "https://stripe.com" });
    expect(blockedRes.status).toBe(402);
    const blockedBody = (await blockedRes.json()) as { code: string; upgradeUrl: string };
    expect(blockedBody.code).toBe("QUOTA_EXCEEDED");
    expect(blockedBody.upgradeUrl).toBe("https://extractvibe.com/pricing");

    // 2. checkout.session.completed -> upgrades to Starter (5,000 credits)
    mockSubscriptionOverride = {
      id: "sub_starter_1",
      customer: "cus_lifecycle_1",
      status: "active",
      cancel_at_period_end: false,
      current_period_end: 1800000000,
      items: { data: [{ price: { id: "price_starter_19" } }] },
    };

    const checkoutEvt = JSON.stringify({
      id: "evt_checkout_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_1",
          customer: "cus_lifecycle_1",
          subscription: "sub_starter_1",
          client_reference_id: user.id,
          metadata: { userId: user.id, plan_tier: "starter" },
        },
      },
    });
    const wh1 = await call(
      "/api/v1/billing/webhook",
      { "Stripe-Signature": await signWebhook(checkoutEvt) },
      checkoutEvt
    );
    expect(wh1.status).toBe(200);

    // Starter extraction succeeds and deducts 1 from 5,000
    const starterExtract = await call("/api/extract", user.headers, { url: "https://linear.app" });
    expect(starterExtract.status).toBe(202);
    const creditsAfterExtract = (await (await call("/api/credits", user.headers)).json()) as {
      credits: number;
      plan: string;
      monthlyAllowance: number;
    };
    expect(creditsAfterExtract).toEqual({
      credits: 4999,
      plan: "starter",
      monthlyAllowance: 5000,
    });

    // Duplicate checkout event is ignored (balance stays 4999)
    const whDup = await call(
      "/api/v1/billing/webhook",
      { "Stripe-Signature": await signWebhook(checkoutEvt) },
      checkoutEvt
    );
    expect(await whDup.json()).toEqual({ received: true, duplicate: true });
    expect(((await (await call("/api/credits", user.headers)).json()) as { credits: number }).credits).toBe(
      4999
    );

    // Same-period cancel_at_period_end update preserves balance (4999)
    const cancelToggleEvt = JSON.stringify({
      id: "evt_sub_cancel_toggle",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_starter_1",
          customer: "cus_lifecycle_1",
          status: "active",
          cancel_at_period_end: true,
          current_period_end: 1800000000,
          items: { data: [{ price: { id: "price_starter_19" } }] },
        },
      },
    });
    expect(
      (
        await call(
          "/api/v1/billing/webhook",
          { "Stripe-Signature": await signWebhook(cancelToggleEvt) },
          cancelToggleEvt
        )
      ).status
    ).toBe(200);
    expect(((await (await call("/api/credits", user.headers)).json()) as { credits: number }).credits).toBe(
      4999
    );

    // Active subscriber trying to open a second Checkout gets 409
    expect(
      (await call("/api/v1/billing/checkout", user.headers, { plan: "pro" })).status
    ).toBe(409);

    // 3. Upgrade Starter -> Pro via customer.subscription.updated (unlimited!)
    const proUpgradeEvt = JSON.stringify({
      id: "evt_sub_pro_upgrade",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_starter_1",
          customer: "cus_lifecycle_1",
          status: "active",
          cancel_at_period_end: false,
          current_period_end: 1802592000,
          items: { data: [{ price: { id: "price_pro_49" } }] },
        },
      },
    });
    expect(
      (
        await call(
          "/api/v1/billing/webhook",
          { "Stripe-Signature": await signWebhook(proUpgradeEvt) },
          proUpgradeEvt
        )
      ).status
    ).toBe(200);

    const statusPro = (await (await call("/api/v1/billing/status", user.headers)).json()) as {
      plan: string;
      unlimited: boolean;
      subscriptionStatus: string;
    };
    expect(statusPro.plan).toBe("pro");
    expect(statusPro.unlimited).toBe(true);
    expect(statusPro.subscriptionStatus).toBe("active");

    // Pro user with 0 credit balance extracts without hitting 402
    const proExtract = await call("/api/extract", user.headers, { url: "https://vercel.com" });
    expect(proExtract.status).toBe(202);

    // 4. invoice.payment_failed -> marks past_due
    const failEvt = JSON.stringify({
      id: "evt_invoice_fail",
      type: "invoice.payment_failed",
      data: {
        object: {
          id: "in_1",
          customer: "cus_lifecycle_1",
          subscription: "sub_starter_1",
        },
      },
    });
    expect(
      (
        await call(
          "/api/v1/billing/webhook",
          { "Stripe-Signature": await signWebhook(failEvt) },
          failEvt
        )
      ).status
    ).toBe(200);
    expect(
      ((await (await call("/api/v1/billing/status", user.headers)).json()) as {
        subscriptionStatus: string;
      }).subscriptionStatus
    ).toBe("past_due");

    // 5. customer.subscription.deleted -> downgrades cleanly to free
    const delEvt = JSON.stringify({
      id: "evt_sub_deleted",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_starter_1",
          customer: "cus_lifecycle_1",
          status: "canceled",
          current_period_end: 1802592000,
        },
      },
    });
    expect(
      (
        await call(
          "/api/v1/billing/webhook",
          { "Stripe-Signature": await signWebhook(delEvt) },
          delEvt
        )
      ).status
    ).toBe(200);
    const statusAfterDelete = (await (await call("/api/v1/billing/status", user.headers)).json()) as {
      plan: string;
      unlimited: boolean;
      subscriptionStatus: string;
    };
    expect(statusAfterDelete.plan).toBe("free");
    expect(statusAfterDelete.unlimited).toBe(false);
    expect(statusAfterDelete.subscriptionStatus).toBe("canceled");
  });
});
