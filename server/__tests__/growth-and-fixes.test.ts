import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { isIndexableSitemapDomain } from "../lib/sitemap-filter";
import {
  DIRECTORY_CACHE_KEY,
  buildBrandBreadcrumbJsonLd,
  buildBrandDatasetJsonLd,
  buildBrandSoftwareAppJsonLd,
  buildDirectoryCollectionJsonLd,
  getDeterministicRelatedBrands,
  listDirectoryBrands,
  listSitemapBrandDomains,
  paginateDirectoryBrands,
} from "../lib/brand-directory";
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

describe("Brand directory, pagination, deterministic graph, and JSON-LD", () => {
  it("lists clean D1 extractions, normalizes www., and strictly excludes NSFW domains", async () => {
    await env.CACHE.delete(DIRECTORY_CACHE_KEY);
    await env.DB.prepare(
      `INSERT OR IGNORE INTO "user" (id, name, email) VALUES ('u-dir', 'DirBot', 'dirbot@example.com')`
    ).run();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO extraction (id, "userId", domain, url, status, "schemaVersion", "qualityScore")
       VALUES ('dir-1', 'u-dir', 'posthog.com', 'https://posthog.com', 'complete', 'v1', 82),
              ('dir-2', 'u-dir', 'www.posthog.com', 'https://www.posthog.com', 'complete', 'v1', 90),
              ('dir-3', 'u-dir', 'mistral.ai', 'https://mistral.ai', 'complete', 'v1', 88),
              ('dir-4', 'u-dir', 'pornhub.com', 'https://pornhub.com', 'complete', 'v1', 70),
              ('dir-5', 'u-dir', 'dirty.xxx', 'https://dirty.xxx', 'complete', 'v1', 75),
              ('dir-6', 'u-dir', 'failed-site.com', 'https://failed-site.com', 'failed', 'v1', 10)`
    ).run();

    const directory = await listDirectoryBrands(env);
    const domains = directory.map((b) => b.domain);

    expect(domains).toContain("posthog.com");
    expect(domains).toContain("mistral.ai");
    expect(domains).toContain("vercel.com");
    expect(domains.filter((d) => d === "posthog.com")).toHaveLength(1);
    expect(domains).not.toContain("www.posthog.com");
    expect(domains).not.toContain("pornhub.com");
    expect(domains).not.toContain("dirty.xxx");
    expect(domains).not.toContain("failed-site.com");

    const sitemapDomains = await listSitemapBrandDomains(env);
    expect(sitemapDomains).toContain("posthog.com");
    expect(sitemapDomains).toContain("mistral.ai");
    expect(sitemapDomains).not.toContain("pornhub.com");
    expect(sitemapDomains).not.toContain("dirty.xxx");
  });

  it("paginates and filters by A-Z letter and category with zero orphan brands", async () => {
    await env.CACHE.delete(DIRECTORY_CACHE_KEY);
    const directory = await listDirectoryBrands(env);

    // Every single valid brand appears across the paginated slices
    const pageSize = 10;
    const firstPage = paginateDirectoryBrands(directory, { page: 1, pageSize });
    expect(firstPage.totalAll).toBe(directory.length);

    const seen = new Set<string>();
    for (let p = 1; p <= firstPage.totalPages; p++) {
      const slice = paginateDirectoryBrands(directory, { page: p, pageSize });
      for (const item of slice.items) {
        seen.add(item.domain);
      }
    }
    expect(seen.size).toBe(directory.length);

    // Letter filter returns only matching initials
    const vBrands = paginateDirectoryBrands(directory, { letter: "V" });
    expect(vBrands.items.length).toBeGreaterThan(0);
    expect(vBrands.items.every((b) => b.domain.startsWith("v"))).toBe(true);
    expect(vBrands.items.some((b) => b.domain === "vercel.com")).toBe(true);

    // Category filter returns only matching category
    const aiBrands = paginateDirectoryBrands(directory, { category: "AI & LLMs" });
    expect(aiBrands.items.length).toBeGreaterThan(0);
    expect(aiBrands.items.every((b) => b.category === "AI & LLMs")).toBe(true);
    expect(aiBrands.items.some((b) => b.domain === "mistral.ai")).toBe(true);
  });

  it("builds a deterministic 6-8 related brand graph with zero orphan nodes and zero NSFW links", async () => {
    await env.CACHE.delete(DIRECTORY_CACHE_KEY);
    const synthetic = Array.from({ length: 40 }, (_, i) => ({
      domain: `brand-${String(i).padStart(2, "0")}.example.com`,
      name: `Brand ${i}`,
      category: "Web & SaaS" as const,
      letter: "B",
      featured: false,
    }));
    const directory = [
      ...(await listDirectoryBrands(env)),
      ...synthetic,
      {
        domain: "xnxx.com",
        name: "Blocked",
        category: "Web & SaaS" as const,
        letter: "X",
        featured: false,
      },
    ];

    const incomingCounts = new Map<string, number>();
    const cleanDomains = directory
      .map((b) => b.domain)
      .filter((d) => isIndexableSitemapDomain(d));

    for (const d of cleanDomains) {
      const firstRun = getDeterministicRelatedBrands(d, directory, { count: 8 });
      const secondRun = getDeterministicRelatedBrands(d, directory, { count: 8 });

      expect(firstRun.length).toBeGreaterThanOrEqual(6);
      expect(firstRun.length).toBeLessThanOrEqual(8);
      expect(firstRun.map((r) => r.domain)).toEqual(secondRun.map((r) => r.domain));
      expect(firstRun.some((r) => r.domain === d)).toBe(false);
      expect(firstRun.some((r) => r.domain === "xnxx.com")).toBe(false);

      for (const rel of firstRun) {
        incomingCounts.set(rel.domain, (incomingCounts.get(rel.domain) || 0) + 1);
      }
    }

    // Every single valid brand node must have at least one incoming link (zero orphans)
    for (const d of cleanDomains) {
      expect(incomingCounts.get(d) || 0).toBeGreaterThanOrEqual(1);
    }
  });

  it("produces valid Dataset, SoftwareApplication, BreadcrumbList, and CollectionPage JSON-LD with no em dashes", async () => {
    const dataset = buildBrandDatasetJsonLd("vercel.com", mockBrandKitFull, "Vercel");
    const appLd = buildBrandSoftwareAppJsonLd();
    const crumb = buildBrandBreadcrumbJsonLd("vercel.com", "Vercel");
    const directory = await listDirectoryBrands(env);
    const collection = buildDirectoryCollectionJsonLd(directory.slice(0, 10), 1, 72, directory.length);

    expect(dataset["@type"]).toBe("Dataset");
    expect(dataset.url).toBe("https://extractvibe.com/brand/vercel.com");
    expect(appLd["@type"]).toBe("SoftwareApplication");
    expect(crumb["@type"]).toBe("BreadcrumbList");
    expect(collection["@type"]).toBe("CollectionPage");

    const serialized = JSON.stringify([dataset, appLd, crumb, collection]);
    expect(serialized).not.toMatch(/[—–]/);
  });
});
