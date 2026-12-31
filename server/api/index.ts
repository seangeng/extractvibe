import { Hono } from "hono";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { checkVisit, linkVisit } from "@fingerprintiq/server";
import type { Env } from "../env";
import type { ExtractVibeBrandKit } from "../schema/v1";
import { createAuth } from "../lib/auth";
import { resolveAuth, isAdminUser, type AuthResult } from "../lib/auth-middleware";
import {
  checkRateLimit,
  setRateLimitHeaders,
  rateLimitResponse,
  getClientId,
  getTier,
} from "../lib/rate-limit";
import { hmacSha256Hex, sha256Hex, randomHex } from "../lib/crypto";
import { AgentBootstrapRequest } from "../schema/api";
import { billingRouter } from "./billing";

export const apiRouter = new Hono<{ Bindings: Env }>();

// Self-serve Stripe billing endpoints
apiRouter.route("/v1/billing", billingRouter);

/** Monthly credits of the free plan: once per device, see claimFreeCredits. */
const FREE_CREDITS = 500;
/** Monthly credits of agent accounts, and of accounts without a device of their own. */
const LIMITED_CREDITS = 25;

/**
 * Block private, reserved, and loopback hostnames to prevent SSRF.
 */
function isPrivateHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, ""); // strip IPv6 brackets
  // Loopback & special names
  if (h === "localhost" || h.endsWith(".local") || h === "0.0.0.0" || h === "::1") return true;
  // IPv4 private/reserved ranges
  if (/^127\./.test(h)) return true;           // 127.0.0.0/8
  if (/^10\./.test(h)) return true;            // 10.0.0.0/8
  if (/^192\.168\./.test(h)) return true;      // 192.168.0.0/16
  if (/^169\.254\./.test(h)) return true;      // link-local
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) return true; // CGN 100.64.0.0/10
  // 172.16.0.0/12
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  // IPv6 private/reserved
  if (/^f[cd]/.test(h)) return true;           // fc00::/7 unique local
  if (/^fe80/.test(h)) return true;            // link-local
  if (/^ff/.test(h)) return true;              // multicast
  return false;
}

// ---------------------------------------------------------------------------
// Request logging middleware — logs every API request to the request_log table.
// Runs AFTER the handler completes so we can capture the status code and latency.
// The userId is set by route handlers via c.set("authUserId", ...) if available.
// ---------------------------------------------------------------------------
apiRouter.use("*", async (c, next) => {
  const start = Date.now();
  await next();

  // Fire-and-forget — don't block the response
  const latencyMs = Date.now() - start;
  const userId = (c.get("authUserId" as never) as string | undefined) || null;

  c.executionCtx.waitUntil(
    c.env.DB.prepare(
      `INSERT INTO request_log (id, "userId", endpoint, domain, "statusCode", "latencyMs", "createdAt")
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
    )
      .bind(
        crypto.randomUUID(),
        userId,
        `${c.req.method} ${c.req.path}`,
        null,
        c.res.status,
        latencyMs
      )
      .run()
      .catch(() => {}) // Non-fatal
  )
});

// OpenAPI spec (static, hand-maintained)
apiRouter.get("/openapi.json", async (c) => {
  const cached = await c.env.CACHE.get("openapi:spec", "json");
  if (cached) return c.json(cached);

  // Inline minimal spec — the full spec is at /docs
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "ExtractVibe API",
      version: "0.1.0",
      description: "Open-source brand intelligence API. Extract colors, typography, voice, personality, and design system from any website.",
      contact: { url: "https://extractvibe.com" },
    },
    servers: [{ url: "https://extractvibe.com", description: "Production" }],
    paths: {
      "/api/health": { get: { summary: "Health check", responses: { "200": { description: "OK" } } } },
      "/api/extract": { post: { summary: "Start brand extraction", description: "Anonymous: 3/day. Authenticated: uses 1 credit (Pro plan is unlimited).", requestBody: { content: { "application/json": { schema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] } } } }, responses: { "202": { description: "Extraction started" }, "402": { description: "Credit quota exceeded (includes upgradeUrl)" }, "429": { description: "Rate limited" } } } },
      "/api/extract/{jobId}": { get: { summary: "Poll job status", parameters: [{ name: "jobId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Job status" } } } },
      "/api/extract/{jobId}/result": { get: { summary: "Get extraction result", responses: { "200": { description: "Full brand kit" } } } },
      "/api/extract/{jobId}/export/{format}": { get: { summary: "Export brand kit", parameters: [{ name: "format", in: "path", required: true, schema: { type: "string", enum: ["json", "css", "tailwind", "markdown", "tokens", "design-md"] } }], responses: { "200": { description: "Exported file" } } } },
      "/api/brand/{domain}": { get: { summary: "Get cached brand kit by domain", responses: { "200": { description: "Brand kit" }, "404": { description: "Not found" } } } },
      "/api/brand/{domain}/export/{format}": { get: { summary: "Public export of cached brand kit", parameters: [{ name: "domain", in: "path", required: true, schema: { type: "string" } }, { name: "format", in: "path", required: true, schema: { type: "string", enum: ["json", "css", "tailwind", "markdown", "tokens", "design-md"] } }], responses: { "200": { description: "Exported tokens or stylesheet" }, "400": { description: "Invalid format" }, "404": { description: "Not found" } } } },
      "/api/brand/{domain}/design.md": { get: { summary: "Public DESIGN.md for the domain", description: "Returns a DESIGN.md file (text/markdown) conforming to the Google DESIGN.md spec. Drop into any project root for AI agents to consume. Edge-cached 1h.", responses: { "200": { description: "DESIGN.md content", content: { "text/markdown": {} } }, "404": { description: "Not extracted yet" } } } },
      "/api/brand/{domain}/design.md/lint": { get: { summary: "Lint report for a domain's DESIGN.md", responses: { "200": { description: "JSON lint findings (errors + warnings)" } } } },
      "/api/assets/{key}": { get: { summary: "Read a public extracted brand asset", responses: { "200": { description: "Asset bytes" }, "404": { description: "Asset not found" } } } },
      "/api/extract/history": { get: { summary: "List extraction history", security: [{ cookieAuth: [] }, { apiKeyAuth: [] }], responses: { "200": { description: "Extraction list" } } } },
      "/api/credits": { get: { summary: "Get credit balance", security: [{ cookieAuth: [] }, { apiKeyAuth: [] }], responses: { "200": { description: "Credits" } } } },
      "/api/v1/billing/status": { get: { summary: "Get billing config and current subscription status", responses: { "200": { description: "Billing status" } } } },
      "/api/v1/billing/checkout": { post: { summary: "Create Stripe Checkout session for Starter or Pro", security: [{ cookieAuth: [] }], responses: { "200": { description: "Checkout URL" }, "401": { description: "Unauthorized" }, "503": { description: "Billing disabled" } } } },
      "/api/v1/billing/portal": { post: { summary: "Create Stripe Customer Portal session", security: [{ cookieAuth: [] }], responses: { "200": { description: "Portal URL" }, "401": { description: "Unauthorized" }, "503": { description: "Billing disabled" } } } },
      "/api/v1/billing/webhook": { post: { summary: "Stripe webhook receiver (HMAC-SHA256 verified)", responses: { "200": { description: "Event received" }, "400": { description: "Invalid signature" } } } },
      "/api/keys": { get: { summary: "List API keys", security: [{ cookieAuth: [] }], responses: { "200": { description: "Key list" } } }, post: { summary: "Create API key", security: [{ cookieAuth: [] }], responses: { "201": { description: "Key created" } } } },
      "/api/keys/{id}": { delete: { summary: "Revoke API key", security: [{ cookieAuth: [] }], responses: { "200": { description: "Key revoked" } } } },
      "/api/agent/bootstrap": { post: { summary: "Self-provision an API key for AI agents", description: "No auth required. Rate limited to 3 per IP per 24h. Creates a pseudo-user with 25 credits and returns an API key with a 30-day claim URL.", requestBody: { content: { "application/json": { schema: { type: "object", properties: { agent_name: { type: "string", minLength: 1, maxLength: 64, pattern: "^[a-zA-Z0-9-]+$" }, contact_email: { type: "string", format: "email" } }, required: ["agent_name"] } } } }, responses: { "201": { description: "Agent bootstrapped successfully" }, "400": { description: "Invalid request" }, "429": { description: "Rate limited" } } } },
    },
    components: {
      securitySchemes: {
        cookieAuth: { type: "apiKey", in: "cookie", name: "__Secure-better-auth.session_token" },
        apiKeyAuth: { type: "apiKey", in: "header", name: "x-api-key" },
      },
    },
  };

  await c.env.CACHE.put("openapi:spec", JSON.stringify(spec), { expirationTtl: 86400 });
  return c.json(spec);
});

// ---------------------------------------------------------------------------
// API Index
// ---------------------------------------------------------------------------
apiRouter.get("/", (c) => {
  return c.json({
    name: "ExtractVibe API",
    version: "0.1.0",
    docs: "https://docs.extractvibe.com",
    endpoints: {
      health: "GET /api/health",
      extract: "POST /api/extract",
      status: "GET /api/extract/:jobId",
      result: "GET /api/extract/:jobId/result",
      export: "GET /api/extract/:jobId/export/:format",
      brand: "GET /api/brand/:domain",
      brandExport: "GET /api/brand/:domain/export/:format",
      brandDesignMd: "GET /api/brand/:domain/design.md",
      brandDesignMdLint: "GET /api/brand/:domain/design.md/lint",
      asset: "GET /api/assets/brands/:domain/:key",
      history: "GET /api/extract/history",
      credits: "GET /api/credits",
      billingStatus: "GET /api/v1/billing/status",
      billingCheckout: "POST /api/v1/billing/checkout",
      billingPortal: "POST /api/v1/billing/portal",
      keys: "GET /api/keys",
      agentBootstrap: "POST /api/agent/bootstrap",
    },
  });
});

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
apiRouter.get("/health", (c) => {
  return c.json({ ok: true, version: "0.1.0" });
});

// ---------------------------------------------------------------------------
// Public extracted assets — serves copied logos/screenshots from R2.
// Only the brands/ prefix is exposed; there is no listing endpoint.
// ---------------------------------------------------------------------------
apiRouter.get("/assets/*", async (c) => {
  const url = new URL(c.req.url);
  const encodedKey = url.pathname.replace(/^\/api\/assets\/?/, "");
  let key: string;

  try {
    key = encodedKey.split("/").map(decodeURIComponent).join("/").replace(/^\/+/, "");
  } catch {
    return c.json({ error: "Invalid asset key" }, 400);
  }

  if (!key.startsWith("brands/")) {
    return c.json({ error: "Asset not found" }, 404);
  }

  const object = await c.env.R2_BUCKET.get(key);
  if (!object) {
    return c.json({ error: "Asset not found" }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("Access-Control-Allow-Origin", "*");

  return new Response(object.body, { headers });
});

// ---------------------------------------------------------------------------
// Agent Bootstrap — self-provision an API key for AI agents (no auth required)
// Rate limited to 3 per IP per 24 hours via KV.
// ---------------------------------------------------------------------------
apiRouter.post("/agent/bootstrap", async (c) => {
  // 1. Parse & validate request body
  const raw = await c.req.json().catch(() => ({}));
  const parsed = AgentBootstrapRequest.safeParse(raw);
  if (!parsed.success) {
    const firstError = parsed.error.errors[0];
    return c.json({ error: firstError?.message || "Invalid request body" }, 400);
  }
  const { agent_name, contact_email } = parsed.data;

  // 2. Rate limit: max 3 per IP per 24h using KV
  const ip = c.req.header("cf-connecting-ip") || "unknown";
  const rlKey = `agent-bootstrap:${ip}`;
  const rlRaw = await c.env.CACHE.get(rlKey);
  const rlCount = rlRaw ? parseInt(rlRaw, 10) : 0;

  if (rlCount >= 3) {
    return c.json(
      { error: "Rate limit exceeded. Maximum 3 agent bootstraps per IP per 24 hours." },
      429
    );
  }

  // Increment rate limit counter (24h TTL)
  await c.env.CACHE.put(rlKey, String(rlCount + 1), { expirationTtl: 86400 });

  // 3. Create a pseudo-user in the user table
  const userId = crypto.randomUUID();
  const shortId = randomHex(4); // 8 hex chars for uniqueness
  const syntheticEmail = `${agent_name}-${shortId}@agent.extractvibe.com`;

  await c.env.DB.prepare(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES (?, ?, ?, 0, datetime('now'), datetime('now'))`
  )
    .bind(userId, agent_name, syntheticEmail)
    .run();

  // 4. Initialize credits for agent free tier
  const agentCredits = LIMITED_CREDITS;
  await c.env.DB.prepare(
    `INSERT INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
     VALUES (?, ?, 'free', ?, datetime('now', '+1 month'))`
  )
    .bind(userId, agentCredits, agentCredits)
    .run();

  // 5. Generate API key (same logic as POST /api/keys)
  const rawKey = `ev_${randomHex()}`;
  const keyHash = await sha256Hex(rawKey);
  const keyId = crypto.randomUUID();

  await c.env.DB.prepare(
    `INSERT INTO api_key (id, "userId", name, "keyHash", prefix, "createdAt")
     VALUES (?, ?, ?, ?, 'ev', datetime('now'))`
  )
    .bind(keyId, userId, `${agent_name} (agent bootstrap)`, keyHash)
    .run();

  // 6. Generate claim token and store in KV (30-day TTL)
  const claimToken = randomHex(16); // 32 hex chars
  const claimTtl = 30 * 24 * 60 * 60; // 30 days in seconds
  const claimPayload = JSON.stringify({
    userId,
    agentName: agent_name,
    contactEmail: contact_email || null,
    createdAt: new Date().toISOString(),
  });
  await c.env.CACHE.put(`claim:${claimToken}`, claimPayload, { expirationTtl: claimTtl });

  // 7. Build expiration date (30 days from now)
  const expiresAt = new Date(Date.now() + claimTtl * 1000).toISOString();

  return c.json(
    {
      api_key: rawKey,
      credits: agentCredits,
      claim_url: `https://extractvibe.com/claim/${claimToken}`,
      claim_instructions:
        "Give this URL to a human to link this API key to their account. The key works immediately but expires in 30 days unless claimed.",
      docs_url: "https://docs.extractvibe.com",
      expires_at: expiresAt,
    },
    201
  );
});

// ---------------------------------------------------------------------------
// Extract — start a new extraction job
// Supports both authenticated users (credit-based) and anonymous (3/day by IP)
// ---------------------------------------------------------------------------
apiRouter.post("/extract", async (c) => {
  const auth = await resolveAuth(c);
  const clientId = getClientId(c, auth.userId);
  const tier = getTier(auth.plan || null, auth.authenticated);

  // Admin bypass
  if (auth.authenticated && auth.userId && isAdminUser(c.env, auth.userId)) {
    // Skip rate limit and credit checks
  } else {
    // Rate limit check
    const rl = await checkRateLimit(c.env, clientId, `${tier}:extract`);
    if (!rl.allowed) return rateLimitResponse(c, rl);
    setRateLimitHeaders(c, rl);

    // Credit check for authenticated users (Pro plan has unlimited extractions)
    if (auth.authenticated && auth.userId && auth.plan !== "pro") {
      const origin = (c.env.BETTER_AUTH_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
      const quotaPayload = {
        error: "No credits remaining. Upgrade your plan or wait for monthly reset.",
        code: "QUOTA_EXCEEDED",
        plan: auth.plan || "free",
        upgradeUrl: `${origin}/pricing`,
      };
      const credits = await getUserCredits(c.env, auth.userId);
      if (credits <= 0) {
        return c.json(quotaPayload, 402);
      }
      const deducted = await deductCredit(c.env, auth.userId);
      if (!deducted) {
        return c.json(quotaPayload, 402);
      }
    }
  }

  // Validate input
  const body = await c.req.json<{ url?: string }>();
  if (!body.url) {
    return c.json({ error: "Missing required field: url" }, 400);
  }

  let parsedUrl: URL;
  try {
    let inputUrl = body.url.trim();
    if (inputUrl.length > 2048) {
      return c.json({ error: "URL too long (max 2048 characters)" }, 400);
    }
    if (!inputUrl.startsWith("http")) inputUrl = `https://${inputUrl}`;
    parsedUrl = new URL(inputUrl);
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      throw new Error("Invalid protocol");
    }
    // Block private/reserved hostnames to prevent SSRF
    if (isPrivateHostname(parsedUrl.hostname)) {
      return c.json({ error: "Private/internal URLs are not allowed" }, 400);
    }
  } catch {
    return c.json({ error: "Invalid URL" }, 400);
  }

  const domain = parsedUrl.hostname.replace(/^www\./, "");
  const userId = auth.userId || `anon:${clientId}`;

  // Deduplication: reject if the same user already has a queued/running extraction for this domain
  const existing = await c.env.DB.prepare(
    `SELECT id FROM extraction WHERE "userId" = ? AND domain = ? AND status IN ('queued', 'running') LIMIT 1`
  ).bind(userId, domain).first<{ id: string }>();

  if (existing) {
    return c.json({ error: "Extraction already in progress for this domain", jobId: existing.id }, 409);
  }

  const jobId = crypto.randomUUID();

  // Write extraction record
  await c.env.DB.prepare(
    `INSERT INTO extraction (id, "userId", domain, url, status, "schemaVersion", "createdAt")
     VALUES (?, ?, ?, ?, 'queued', 'v1', datetime('now'))`
  )
    .bind(jobId, userId, domain, parsedUrl.toString())
    .run();

  // Start workflow
  const instance = await c.env.EXTRACT_BRAND.create({
    id: jobId,
    params: {
      url: parsedUrl.toString(),
      jobId,
      userId,
    },
  });

  return c.json({ jobId: instance.id, domain }, 202);
});

// ---------------------------------------------------------------------------
// Extract — history (authenticated only)
// ---------------------------------------------------------------------------
apiRouter.get("/extract/history", async (c) => {
  const auth = await withAuthAndRateLimit(c, "read");

  const result = await c.env.DB.prepare(
    `SELECT id, domain, url, status, "durationMs", "qualityScore", "errorMessage",
            "designMdLintStatus", "designMdLintErrorCount", "designMdLintWarningCount",
            "createdAt", "completedAt"
     FROM extraction
     WHERE "userId" = ?
     ORDER BY "createdAt" DESC
     LIMIT 50`
  )
    .bind(auth.userId)
    .all();

  return c.json({ extractions: result.results || [] });
});

// ---------------------------------------------------------------------------
// Extract — poll job status (open — anyone with the jobId can poll)
// ---------------------------------------------------------------------------
apiRouter.get("/extract/:jobId", async (c) => {
  await withRateLimit(c, "read");
  const jobId = c.req.param("jobId");

  try {
    const instance = await c.env.EXTRACT_BRAND.get(jobId);
    const status = await instance.status();

    // Augment with D1 quality + error info so callers can see when an
    // extraction "completed" but was gated as low quality.
    const dbRow = await c.env.DB.prepare(
      `SELECT status, "qualityScore", "errorMessage" FROM extraction WHERE id = ?`
    ).bind(jobId).first<{ status: string; qualityScore: number | null; errorMessage: string | null }>();

    return c.json({
      jobId,
      status,
      ...(dbRow && {
        dbStatus: dbRow.status,
        qualityScore: dbRow.qualityScore,
        errorMessage: dbRow.errorMessage,
      }),
    });
  } catch {
    return c.json({ error: "Job not found" }, 404);
  }
});

// ---------------------------------------------------------------------------
// Extract — get cached result (open — anyone with the jobId can read)
// ---------------------------------------------------------------------------
apiRouter.get("/extract/:jobId/result", async (c) => {
  await withRateLimit(c, "read");
  const jobId = c.req.param("jobId");
  const cached = await c.env.CACHE.get(`result:${jobId}`, "json");

  if (!cached) {
    return c.json({ error: "Result not found or still processing" }, 404);
  }

  return c.json(cached);
});

// ---------------------------------------------------------------------------
// Brand — get result by domain (public, rate-limited)
// ---------------------------------------------------------------------------
apiRouter.get("/brand/:domain", async (c) => {
  await withRateLimit(c, "read");
  const domain = c.req.param("domain");
  const cached = await c.env.CACHE.get(`brand:${domain}`, "json");

  if (!cached) {
    return c.json({ error: "Brand not found. Extract it first." }, 404);
  }

  return c.json(cached);
});

// ---------------------------------------------------------------------------
// Brand Export — public export by cached domain (css, tailwind, tokens, markdown, json, design-md)
// ---------------------------------------------------------------------------
apiRouter.get("/brand/:domain/export/:format", async (c) => {
  await withRateLimit(c, "read");
  const domain = c.req.param("domain").toLowerCase().replace(/^www\./, "");
  const format = c.req.param("format").toLowerCase();

  const validFormats = new Set(["json", "css", "tailwind", "markdown", "tokens", "design-md"]);
  if (!validFormats.has(format)) {
    return c.json({ error: "Invalid format. Use: json, css, tailwind, markdown, tokens, design-md" }, 400);
  }

  const cached = await c.env.CACHE.get(`brand:${domain}`, "json");
  if (!cached) {
    return c.json({ error: "Brand not found. Extract it first." }, 404);
  }

  const kit = cached as ExtractVibeBrandKit;
  const safeDomain = (kit.meta?.domain || domain).replace(/[^a-z0-9.-]/gi, "");
  const download = c.req.query("download") === "1";

  if (format === "json") {
    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    };
    if (download) {
      headers["Content-Disposition"] = `attachment; filename="${safeDomain}-brand-kit.json"`;
    }
    return new Response(JSON.stringify(kit, null, 2), { headers });
  }

  if (format === "design-md") {
    let content = await c.env.CACHE.get(`design-md:${domain}`, "text");
    if (!content) {
      const { generateDesignMd } = await import("../lib/extractor/generate-design-md");
      const dm = await generateDesignMd(kit, {
        llmConfig: { openRouterApiKey: c.env.OPENROUTER_API_KEY },
      });
      content = dm.content;
      await c.env.CACHE.put(`design-md:${domain}`, content, { expirationTtl: 60 * 60 * 72 });
    }
    const headers: Record<string, string> = {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    };
    if (download) {
      headers["Content-Disposition"] = `attachment; filename="DESIGN.md"`;
    }
    return new Response(content, { headers });
  }

  const { exportCssVariables, exportTailwindConfig, exportMarkdownReport, exportDesignTokens } =
    await import("../lib/export-formats");

  const exporters: Record<string, { fn: (k: ExtractVibeBrandKit) => string; contentType: string; ext: string }> = {
    css: { fn: exportCssVariables, contentType: "text/css; charset=utf-8", ext: "variables.css" },
    tailwind: { fn: exportTailwindConfig, contentType: "text/css; charset=utf-8", ext: "tailwind-theme.css" },
    markdown: { fn: exportMarkdownReport, contentType: "text/markdown; charset=utf-8", ext: "brand-report.md" },
    tokens: { fn: exportDesignTokens, contentType: "application/json; charset=utf-8", ext: "design-tokens.json" },
  };

  const exporter = exporters[format];
  const headers: Record<string, string> = {
    "Content-Type": exporter.contentType,
    "Cache-Control": "public, max-age=3600, s-maxage=3600",
  };
  if (download) {
    headers["Content-Disposition"] = `attachment; filename="${safeDomain}-${exporter.ext}"`;
  }

  return new Response(exporter.fn(kit), { headers });
});

// ---------------------------------------------------------------------------
// Brand DESIGN.md — public per-domain DESIGN.md (text/markdown, edge-cached)
// Designed to drop straight into the root of any project as `DESIGN.md`.
// Fully discoverable via <link rel="alternate"> + sitemap.
// ---------------------------------------------------------------------------
apiRouter.get("/brand/:domain/design.md", async (c) => {
  await withRateLimit(c, "read");
  const domain = c.req.param("domain");

  // 1. Try the pre-generated cached file first
  let content = await c.env.CACHE.get(`design-md:${domain}`, "text");

  // 2. Fall back to generating on-demand from the cached JSON kit
  if (!content) {
    const cachedKit = await c.env.CACHE.get(`brand:${domain}`, "json") as ExtractVibeBrandKit | null;
    if (!cachedKit) {
      return new Response(
        `# DESIGN.md not found\n\nNo brand kit cached for "${domain}". Trigger an extraction at https://extractvibe.com/dashboard/extract first.`,
        { status: 404, headers: { "Content-Type": "text/markdown; charset=utf-8" } }
      );
    }
    const { generateDesignMd } = await import("../lib/extractor/generate-design-md");
    const dm = await generateDesignMd(cachedKit, {
      llmConfig: {
        openRouterApiKey: c.env.OPENROUTER_API_KEY,
      },
    });
    content = dm.content;
    await c.env.CACHE.put(`design-md:${domain}`, content, { expirationTtl: 60 * 60 * 72 });
  }

  return new Response(content, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      // Inline-by-default so it renders in the browser; agents will save with
      // the canonical name from the URL.
      "Link": `<https://extractvibe.com/api/brand/${domain}>; rel="canonical"; type="application/json"`,
    },
  });
});

// ---------------------------------------------------------------------------
// Brand DESIGN.md lint — JSON report of linter findings for the domain's file
// ---------------------------------------------------------------------------
apiRouter.get("/brand/:domain/design.md/lint", async (c) => {
  await withRateLimit(c, "read");
  const domain = c.req.param("domain");
  const content = await c.env.CACHE.get(`design-md:${domain}`, "text");
  if (!content) return c.json({ error: "DESIGN.md not generated for this domain yet." }, 404);
  const { lintDesignMd } = await import("../lib/design-md-lint");
  return c.json(lintDesignMd(content));
});

// ---------------------------------------------------------------------------
// Export — download brand kit in various formats (authenticated only)
// ---------------------------------------------------------------------------
apiRouter.get("/extract/:jobId/export/:format", async (c) => {
  const auth = await withAuthAndRateLimit(c, "read");

  const jobId = c.req.param("jobId");
  const format = c.req.param("format");

  // Verify the authenticated user owns this extraction
  const extraction = await c.env.DB.prepare(
    `SELECT "userId" FROM extraction WHERE id = ?`
  ).bind(jobId).first<{ userId: string }>();

  if (!extraction || extraction.userId !== auth.userId) {
    return c.json({ error: "Result not found" }, 404);
  }

  const cached = await c.env.CACHE.get(`result:${jobId}`, "json");
  if (!cached) return c.json({ error: "Result not found" }, 404);

  const kit = cached as ExtractVibeBrandKit;
  const domain = kit.meta?.domain || "brand";

  if (format === "json") {
    return new Response(JSON.stringify(kit, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${domain}-brand-kit.json"`,
      },
    });
  }

  // DESIGN.md is special — it's pre-generated by the workflow and stored in KV.
  // Read directly to avoid re-running the LLM call on every download.
  if (format === "design-md") {
    const cachedMd = await c.env.CACHE.get(`design-md:${jobId}`, "text");
    if (!cachedMd) {
      // Fall back to generating on-demand — useful for older extractions
      // that pre-date the design.md feature.
      const { generateDesignMd } = await import("../lib/extractor/generate-design-md");
      const dm = await generateDesignMd(kit, {
        llmConfig: {
          openRouterApiKey: c.env.OPENROUTER_API_KEY,
        },
      });
      await c.env.CACHE.put(`design-md:${jobId}`, dm.content, { expirationTtl: 60 * 60 * 72 });
      return new Response(dm.content, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="DESIGN.md"`,
          "X-DesignMd-Lint": dm.lintResult.ok ? "ok" : `errors=${dm.lintResult.errors.length},warnings=${dm.lintResult.warnings.length}`,
        },
      });
    }
    return new Response(cachedMd, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="DESIGN.md"`,
      },
    });
  }

  const { exportCssVariables, exportTailwindConfig, exportMarkdownReport, exportDesignTokens } =
    await import("../lib/export-formats");

  const exporters: Record<string, { fn: (k: ExtractVibeBrandKit) => string; contentType: string; ext: string }> = {
    css:      { fn: exportCssVariables,    contentType: "text/css",           ext: "variables.css" },
    tailwind: { fn: exportTailwindConfig,  contentType: "text/css",           ext: "tailwind-theme.css" },
    markdown: { fn: exportMarkdownReport,  contentType: "text/markdown",      ext: "brand-report.md" },
    tokens:   { fn: exportDesignTokens,    contentType: "application/json",   ext: "design-tokens.json" },
  };

  const exporter = exporters[format];
  if (!exporter) {
    return c.json({ error: "Invalid format. Use: json, css, tailwind, markdown, tokens, design-md" }, 400);
  }

  return new Response(exporter.fn(kit), {
    headers: {
      "Content-Type": exporter.contentType,
      "Content-Disposition": `attachment; filename="${domain}-${exporter.ext}"`,
    },
  });
});

// ---------------------------------------------------------------------------
// Credits (authenticated only)
// ---------------------------------------------------------------------------
apiRouter.get("/credits", async (c) => {
  const auth = await withAuthAndRateLimit(c, "read");
  return c.json(await readCredits(c.env, auth.userId));
});

// The dashboard sends the request ID of its own page view here while an account
// has no credits yet, or only the limited ones. Not for API keys: agents have those.
apiRouter.post("/credits", async (c) => {
  const auth = await withAuthAndRateLimit(c, "read");
  if (auth.viaApiKey) return c.json({ error: "Open the dashboard to get your free credits." }, 403);
  const body = await c.req.json<{ requestId?: unknown } | null>().catch(() => null);
  const note = await claimFreeCredits(c, auth.userId, body?.requestId);
  return c.json({ ...(await readCredits(c.env, auth.userId)), note });
});

// ---------------------------------------------------------------------------
// Support chat — proves to RogerIQ who is signed in (browser session only)
// ---------------------------------------------------------------------------
apiRouter.get("/support-signature", async (c) => {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  const secret = c.env.ROGERIQ_WIDGET_SECRET;
  // Anyone can sign up with an address that isn't theirs, so only a verified one counts.
  const signature =
    secret && session?.user.emailVerified ? await hmacSha256Hex(secret, session.user.email.toLowerCase()) : null;
  c.header("Cache-Control", "private, no-store");
  return c.json({ signature });
});

// ---------------------------------------------------------------------------
// API Keys — CRUD (authenticated only)
// ---------------------------------------------------------------------------
apiRouter.post("/keys", async (c) => {
  const auth = await withAuthAndRateLimit(c, "read");
  const body = await c.req.json<{ name?: string }>();
  const name = (body.name || "Default").slice(0, 100);
  const rawKey = `ev_${randomHex()}`;
  const keyHash = await sha256Hex(rawKey);
  const id = crypto.randomUUID();

  await c.env.DB.prepare(
    `INSERT INTO api_key (id, "userId", name, "keyHash", prefix, "createdAt")
     VALUES (?, ?, ?, ?, 'ev', datetime('now'))`
  ).bind(id, auth.userId, name, keyHash).run();

  return c.json({ id, name, key: rawKey }, 201);
});

apiRouter.get("/keys", async (c) => {
  const auth = await withAuthAndRateLimit(c, "read");
  const result = await c.env.DB.prepare(
    `SELECT id, name, "createdAt", "lastUsedAt" FROM api_key WHERE "userId" = ? ORDER BY "createdAt" DESC`
  ).bind(auth.userId).all();

  return c.json({ keys: result.results || [] });
});

apiRouter.delete("/keys/:id", async (c) => {
  const auth = await withAuthAndRateLimit(c, "read");
  const keyId = c.req.param("id");
  const result = await c.env.DB.prepare(
    `DELETE FROM api_key WHERE id = ? AND "userId" = ?`
  ).bind(keyId, auth.userId).run();

  if (!result.meta.changes) {
    return c.json({ error: "Key not found" }, 404);
  }

  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Claim — link an agent-bootstrapped account to a real user
// ---------------------------------------------------------------------------
apiRouter.post("/claim/:token", async (c) => {
  // 1. Require authentication (session cookie — user must be signed in)
  const auth = await withAuthAndRateLimit(c, "read");
  const realUserId = auth.userId;

  // 2. Look up claim token in KV
  const token = c.req.param("token");
  const claimRaw = await c.env.CACHE.get(`claim:${token}`);

  if (!claimRaw) {
    return c.json({ error: "Claim token not found or expired" }, 404);
  }

  // 3. Parse the claim payload
  const claim = JSON.parse(claimRaw) as {
    userId: string;
    agentName: string;
    contactEmail: string | null;
    createdAt: string;
  };

  const agentUserId = claim.userId;

  // Prevent claiming your own account
  if (agentUserId === realUserId) {
    return c.json({ error: "Cannot claim your own account" }, 400);
  }

  // 4. Transfer API keys from agent to real user
  const keysResult = await c.env.DB.prepare(
    `UPDATE api_key SET "userId" = ? WHERE "userId" = ?`
  )
    .bind(realUserId, agentUserId)
    .run();
  const keysTransferred = keysResult.meta.changes ?? 0;

  // 5. Transfer credits from agent to real user
  const agentCredit = await c.env.DB.prepare(
    `SELECT balance FROM credit WHERE "userId" = ?`
  )
    .bind(agentUserId)
    .first<{ balance: number }>();

  const creditsTransferred = agentCredit?.balance ?? 0;

  if (creditsTransferred > 0) {
    // Ensure the real user has a credit row
    await getUserCredits(c.env, realUserId);
    // Add agent's credits to the real user
    await c.env.DB.prepare(
      `UPDATE credit SET balance = balance + ? WHERE "userId" = ?`
    )
      .bind(creditsTransferred, realUserId)
      .run();
  }

  // Delete the agent's credit row
  await c.env.DB.prepare(`DELETE FROM credit WHERE "userId" = ?`)
    .bind(agentUserId)
    .run();

  // 6. Transfer extraction history
  await c.env.DB.prepare(
    `UPDATE extraction SET "userId" = ? WHERE "userId" = ?`
  )
    .bind(realUserId, agentUserId)
    .run();

  // 7. Delete the agent pseudo-user
  await c.env.DB.prepare(`DELETE FROM "user" WHERE id = ?`)
    .bind(agentUserId)
    .run();

  // 8. Delete the claim token from KV
  await c.env.CACHE.delete(`claim:${token}`);

  // 9. Return success
  return c.json({ ok: true, keysTransferred, creditsTransferred });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve auth and apply rate limiting in one call.
 * Returns the auth result and sets rate limit headers.
 * Throws the answer to send if rate limited.
 */
async function withRateLimit(
  c: Context<{ Bindings: Env }>,
  action: "read" | "extract"
): Promise<AuthResult> {
  const auth = await resolveAuth(c);
  // Store userId for the request logging middleware
  if (auth.userId) c.set("authUserId" as never, auth.userId as never);
  const clientId = getClientId(c, auth.userId);
  const tier = getTier(auth.plan || null, auth.authenticated);
  const rl = await checkRateLimit(c.env, clientId, `${tier}:${action}`);
  if (!rl.allowed) throw new HTTPException(429, { res: rateLimitResponse(c, rl) });
  setRateLimitHeaders(c, rl);
  return auth;
}

/**
 * Like `withRateLimit` but also requires authentication.
 * Returns the auth result or throws 401.
 */
async function withAuthAndRateLimit(
  c: Context<{ Bindings: Env }>,
  action: "read" | "extract"
): Promise<AuthResult & { authenticated: true; userId: string }> {
  const auth = await withRateLimit(c, action);
  if (!auth.authenticated || !auth.userId) {
    throw new HTTPException(401, { res: c.json({ error: "Unauthorized" }, 401) });
  }
  return auth as AuthResult & { authenticated: true; userId: string };
}

interface CreditRow {
  balance: number;
  plan: string;
  monthlyAllowance: number;
}

function getCreditRow(env: Env, userId: string): Promise<CreditRow | null> {
  return env.DB.prepare(
    `SELECT balance, plan, "monthlyAllowance" FROM credit WHERE "userId" = ?`
  ).bind(userId).first<CreditRow>();
}

/** What an account has before its device was checked. Without a FingerprintIQ key nothing is checked. */
function startingCredits(env: Env): number {
  return env.FINGERPRINTIQ_SECRET_KEY ? LIMITED_CREDITS : FREE_CREDITS;
}

async function readCredits(env: Env, userId: string) {
  const row = await getCreditRow(env, userId);
  const { balance, plan, monthlyAllowance } =
    row ?? { balance: startingCredits(env), plan: "free", monthlyAllowance: startingCredits(env) };
  return { credits: balance, plan, monthlyAllowance };
}

async function getUserCredits(env: Env, userId: string): Promise<number> {
  const row = await getCreditRow(env, userId);
  if (row) return row.balance;

  const credits = startingCredits(env);
  await env.DB.prepare(
    `INSERT OR IGNORE INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
     VALUES (?, ?, 'free', ?, datetime('now', '+1 month'))`
  ).bind(userId, credits, credits).run();
  return credits;
}

/**
 * Give an account its free credits: 500 a month for a device that has not had
 * them, 25 otherwise. An account with 25 can come back with a visit from a new
 * device, and goes up to 500 once. Returns why it has 25, for the dashboard to say.
 */
async function claimFreeCredits(
  c: Context<{ Bindings: Env }>,
  userId: string,
  requestId: unknown
): Promise<"device_used" | "not_checked" | null> {
  const { DB, FINGERPRINTIQ_SECRET_KEY: secretKey } = c.env;
  const row = await getCreditRow(c.env, userId);
  if (row && (row.plan !== "free" || row.monthlyAllowance !== LIMITED_CREDITS)) return null;

  let note: "device_used" | "not_checked" | null = null;
  if (secretKey) {
    // Request IDs are UUIDs. Anything else could make FingerprintIQ answer with an error, which looks like an outage.
    const id = typeof requestId === "string" && /^[0-9a-f-]{36}$/i.test(requestId) ? requestId : null;
    const { visit, isBlocked, problem } = await checkVisit(id, { secretKey, use: "free-credits" });
    if (isBlocked) {
      note = "not_checked";
    } else if (problem === "unavailable") {
      // An outage never costs a new account its credits. One that has 25 already waits for the next visit.
      note = row ? "not_checked" : null;
    } else if (!visit) {
      note = "not_checked";
    } else if (!visit.identity?.lowEntropy) {
      // With low entropy the ID can belong to many devices, so it proves nothing.
      await DB.prepare(
        `INSERT OR IGNORE INTO free_credit_device ("visitorId", "userId") VALUES (?, ?)`
      ).bind(visit.visitorId, userId).run();
      const holder = await DB.prepare(
        `SELECT "userId" FROM free_credit_device WHERE "visitorId" = ?`
      ).bind(visit.visitorId).first<{ userId: string }>();
      if (holder?.userId !== userId) note = "device_used";
    }
    if (visit) c.executionCtx.waitUntil(linkVisit(visit.requestId, userId, { secretKey }));
  }

  if (note) {
    await getUserCredits(c.env, userId); // Creates the row with 25 when there is none.
    return note;
  }

  // The allowance changes with the balance, so the same account cannot be raised twice.
  await DB.prepare(
    `INSERT INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
     VALUES (?1, ?2, 'free', ?2, datetime('now', '+1 month'))
     ON CONFLICT ("userId") DO UPDATE SET balance = balance + ?2 - ?3, "monthlyAllowance" = ?2
     WHERE plan = 'free' AND "monthlyAllowance" = ?3`
  ).bind(userId, FREE_CREDITS, LIMITED_CREDITS).run();
  return null;
}

async function deductCredit(env: Env, userId: string): Promise<boolean> {
  const result = await env.DB.prepare(
    `UPDATE credit SET balance = balance - 1 WHERE "userId" = ? AND balance > 0`
  ).bind(userId).run();
  return (result.meta.changes ?? 0) > 0;
}
