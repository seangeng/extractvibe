import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import worker from "../../workers/app";

vi.mock("../workflows/extract-brand", () => ({ ExtractBrandWorkflow: class {} }));
vi.mock("../durable-objects/job-progress", () => ({ JobProgressDO: class {} }));

const BASE = "https://extractvibe.com";
const SIGNATURE = "0d43236a917ab960c2758209043c9648f84bb8bd49aad5b88b0b2b44a700f910";

let mf: Miniflare;
let env: Env;
let cookie: string;

function call(path: string, headers: Record<string, string> = {}, body?: unknown) {
  return worker.fetch(
    new Request(BASE + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined }),
    env,
    { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext
  );
}

const signatureOf = async (cookie: string) =>
  (await (await call("/api/support-signature", { Cookie: cookie })).json<{ signature: string | null }>()).signature;

const emailOf = async (cookie: string) =>
  (await (await call("/api/auth/get-session", { Cookie: cookie })).json<{ user: { email: string } } | null>())?.user.email;

const PASSWORD = "correct horse battery";
const withPassword = (action: "sign-up" | "sign-in", email: string) =>
  call(`/api/auth/${action}/email`, { Origin: BASE }, { name: "Mia", email, password: PASSWORD });

const cookiesOf = (response: Response) => response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");

/** The whole way through Google, which says that this address is verified. Returns the cookies of the new session. */
async function withGoogle(email: string) {
  const start = await call("/api/auth/sign-in/social", { Origin: BASE }, { provider: "google", callbackURL: "/dashboard" });
  const { url } = await start.json<{ url: string }>();
  const claims = Buffer.from(JSON.stringify({ sub: `google-${email}`, name: "Mia", email, email_verified: true })).toString("base64url");
  vi.stubGlobal("fetch", async () => Response.json({ access_token: "token", id_token: `e30.${claims}.x` }));
  const back = await call(`/api/auth/callback/google?code=code&state=${new URL(url).searchParams.get("state")}`, { Cookie: cookiesOf(start) });
  vi.unstubAllGlobals();
  expect(back.headers.get("location")).toBe("/dashboard");
  return cookiesOf(back);
}

const verify = (verified: number) =>
  env.DB.prepare(`UPDATE "user" SET "emailVerified" = ? WHERE email = 'mia@example.com'`).bind(verified).run();

beforeAll(async () => {
  mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"], kvNamespaces: ["CACHE"] });
  env = {
    DB: await mf.getD1Database("DB"),
    CACHE: await mf.getKVNamespace("CACHE"),
    BETTER_AUTH_SECRET: "a-secret-of-at-least-32-characters",
    BETTER_AUTH_URL: BASE,
    ADMIN_USER_IDS: "",
    GOOGLE_CLIENT_ID: "google-id",
    GOOGLE_CLIENT_SECRET: "google-secret",
    GITHUB_CLIENT_ID: "github-id",
    GITHUB_CLIENT_SECRET: "github-secret",
  } as unknown as Env;
  const sql = readFileSync(new URL("../db/migrations/0001_initial.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
  for (const statement of sql.split(";").filter((part) => part.trim())) await env.DB.prepare(statement).run();

  cookie = cookiesOf(await withPassword("sign-up", "Mia@example.com"));
}, 60_000);

afterAll(() => mf.dispose());

beforeEach(async () => {
  env.ROGERIQ_WIDGET_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
  await verify(1);
});

describe("GET /api/support-signature", () => {
  it("signs the verified email of the session, and is never stored", async () => {
    const response = await call("/api/support-signature", { Cookie: cookie });
    expect(await response.json()).toEqual({ signature: SIGNATURE });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("signs nothing for an email that was never verified", async () => {
    await verify(0);
    expect(await (await call("/api/support-signature", { Cookie: cookie })).json()).toEqual({ signature: null });
  });

  it("signs nothing for somebody signed out, whatever the address says", async () => {
    expect(await (await call("/api/support-signature?email=mia@example.com")).json()).toEqual({ signature: null });
  });

  it("ignores an email in the address of somebody signed in", async () => {
    const response = await call("/api/support-signature?email=ben@example.com", { Cookie: cookie });
    expect(await response.json()).toEqual({ signature: SIGNATURE });
  });

  it("signs nothing for an API key", async () => {
    const { key } = await (await call("/api/keys", { Cookie: cookie }, { name: "test" })).json<{ key: string }>();
    expect((await call("/api/keys", { "x-api-key": key })).status).toBe(200);
    expect(await (await call("/api/support-signature", { "x-api-key": key })).json()).toEqual({ signature: null });
  });

  it("signs nothing without the secret", async () => {
    env.ROGERIQ_WIDGET_SECRET = undefined;
    expect(await (await call("/api/support-signature", { Cookie: cookie })).json()).toEqual({ signature: null });
  });
});

describe("the first sign-in that proves the address", () => {
  it("ends the password and the sessions from before it", async () => {
    const email = "victim@example.com";
    const before = cookiesOf(await withPassword("sign-up", email));
    expect(await emailOf(before)).toBe(email);

    const owner = await withGoogle(email);
    expect(await emailOf(owner)).toBe(email);
    expect(await signatureOf(owner)).toBe(createHmac("sha256", env.ROGERIQ_WIDGET_SECRET!).update(email).digest("hex"));
    expect(await emailOf(before)).toBeUndefined();
    expect(await signatureOf(before)).toBeNull();
    expect((await withPassword("sign-in", email)).status).toBe(401);
  });

  it("leaves a verified account its password and sessions", async () => {
    await withGoogle("mia@example.com");
    expect(await emailOf(cookie)).toBe("mia@example.com");
    expect((await withPassword("sign-in", "mia@example.com")).status).toBe(200);
  });

  it("works for somebody new", async () => {
    expect(await emailOf(await withGoogle("new@example.com"))).toBe("new@example.com");
  });
});
