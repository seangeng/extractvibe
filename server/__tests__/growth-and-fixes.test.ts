import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { isIndexableSitemapDomain } from "../lib/sitemap-filter";
import { mockBrandKitFull } from "./fixtures/mock-brand-kit-full";
import worker from "../../workers/app";

vi.mock("../workflows/extract-brand", () => ({ ExtractBrandWorkflow: class {} }));
vi.mock("../durable-objects/job-progress", () => ({ JobProgressDO: class {} }));
vi.mock("@fingerprintiq/server/hono", () => ({
  sentinel: () => (_: unknown, next: () => Promise<void>) => next(),
}));

const BASE = "https://extractvibe.com";
const MIGRATIONS = new URL("../db/migrations/", import.meta.url);

let mf: Miniflare;
let env: Env;

async function call(
  path: string,
  headers: Record<string, string> = {},
  body?: unknown,
  method = body === undefined ? "GET" : "POST"
) {
  const waiting: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(BASE + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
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
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("isIndexableSitemapDomain", () => {
  it("allows normal public domains", () => {
    expect(isIndexableSitemapDomain("stripe.com")).toBe(true);
    expect(isIndexableSitemapDomain("linear.app")).toBe(true);
    expect(isIndexableSitemapDomain("vercel.com")).toBe(true);
    expect(isIndexableSitemapDomain("sub.example.co.uk")).toBe(true);
  });

  it("blocks adult, private, and malformed domains", () => {
    expect(isIndexableSitemapDomain("xnxx.com")).toBe(false);
    expect(isIndexableSitemapDomain("pornhub.com")).toBe(false);
    expect(isIndexableSitemapDomain("example.xxx")).toBe(false);
    expect(isIndexableSitemapDomain("localhost")).toBe(false);
    expect(isIndexableSitemapDomain("127.0.0.1")).toBe(false);
    expect(isIndexableSitemapDomain("not-a-domain")).toBe(false);
  });
});

describe("GET /api/brand/:domain/export/:format", () => {
  beforeAll(async () => {
    await env.CACHE.put("brand:stripe.com", JSON.stringify(mockBrandKitFull));
    await env.CACHE.put("design-md:stripe.com", "# Stripe Design System\n");
  });

  it("serves tailwind, css, tokens, markdown, json, and design-md publicly", async () => {
    const tailwindRes = await call("/api/brand/stripe.com/export/tailwind");
    expect(tailwindRes.status).toBe(200);
    expect(tailwindRes.headers.get("content-type")).toContain("text/css");
    expect(await tailwindRes.text()).toContain("@theme");

    const cssRes = await call("/api/brand/stripe.com/export/css");
    expect(cssRes.status).toBe(200);
    expect(await cssRes.text()).toContain(":root");

    const tokensRes = await call("/api/brand/stripe.com/export/tokens");
    expect(tokensRes.status).toBe(200);
    expect(tokensRes.headers.get("content-type")).toContain("application/json");
    const tokensJson = (await tokensRes.json()) as Record<string, unknown>;
    expect(tokensJson.$name).toContain("stripe.com");

    const mdRes = await call("/api/brand/stripe.com/export/markdown");
    expect(mdRes.status).toBe(200);
    expect(await mdRes.text()).toContain("# Brand Kit: stripe.com");

    const jsonRes = await call("/api/brand/stripe.com/export/json?download=1");
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get("content-disposition")).toContain("stripe.com-brand-kit.json");

    const designMdRes = await call("/api/brand/stripe.com/export/design-md?download=1");
    expect(designMdRes.status).toBe(200);
    expect(designMdRes.headers.get("content-disposition")).toContain("DESIGN.md");
    expect(await designMdRes.text()).toContain("# Stripe Design System");
  });

  it("returns 400 for invalid format and 404 for uncached domain", async () => {
    expect((await call("/api/brand/stripe.com/export/yaml")).status).toBe(400);
    expect((await call("/api/brand/uncached-example-xyz.com/export/tailwind")).status).toBe(404);
  });
});

describe("GET /sitemap.xml", () => {
  it("includes growth pages and clean brands while excluding NSFW domains", async () => {
    await env.CACHE.delete("sitemap:xml");
    await env.DB.prepare(
      `INSERT OR IGNORE INTO "user" (id, name, email) VALUES ('u-sitemap', 'Bot', 'bot@example.com')`
    ).run();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO extraction (id, "userId", domain, url, status, "schemaVersion")
       VALUES ('ex-1', 'u-sitemap', 'stripe.com', 'https://stripe.com', 'complete', 'v1'),
              ('ex-2', 'u-sitemap', 'xnxx.com', 'https://xnxx.com', 'complete', 'v1')`
    ).run();

    const res = await call("/sitemap.xml");
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("https://extractvibe.com/brands");
    expect(xml).toContain("https://extractvibe.com/compare/brandfetch");
    expect(xml).toContain("https://extractvibe.com/brand/stripe.com");
    expect(xml).not.toContain("xnxx.com");
  });
});

describe("POST /api/auth/delete-user", () => {
  it("deletes the signed-in user and cascades account tables while keeping free_credit_device", async () => {
    const signUpRes = await call(
      "/api/auth/sign-up/email",
      { "cf-connecting-ip": "198.51.100.42", Origin: BASE },
      { name: "Grace", email: "grace-delete@example.com", password: "correct horse battery" }
    );
    expect(signUpRes.status).toBe(200);
    const { user } = (await signUpRes.json()) as { user: { id: string } };
    const cookie = signUpRes.headers.get("set-cookie")!.split(";")[0];

    await env.DB.prepare(
      `INSERT INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
       VALUES (?, 500, 'free', 500, datetime('now', '+1 month'))`
    ).bind(user.id).run();
    await env.DB.prepare(
      `INSERT INTO free_credit_device ("visitorId", "userId") VALUES ('dev-delete-test', ?)`
    ).bind(user.id).run();

    const deleteRes = await call(
      "/api/auth/delete-user",
      { Cookie: cookie, Origin: BASE },
      {}
    );
    expect(deleteRes.status).toBe(200);

    const remainingUser = await env.DB.prepare(`SELECT id FROM "user" WHERE id = ?`)
      .bind(user.id)
      .first();
    const remainingCredit = await env.DB.prepare(`SELECT "userId" FROM credit WHERE "userId" = ?`)
      .bind(user.id)
      .first();
    const deviceRecord = await env.DB.prepare(
      `SELECT "visitorId" FROM free_credit_device WHERE "visitorId" = 'dev-delete-test'`
    ).first();

    expect(remainingUser).toBeNull();
    expect(remainingCredit).toBeNull();
    expect(deviceRecord).toEqual({ visitorId: "dev-delete-test" });
  });
});
