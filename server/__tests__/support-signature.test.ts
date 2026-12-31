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
  } as unknown as Env;
  const sql = readFileSync(new URL("../db/migrations/0001_initial.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
  for (const statement of sql.split(";").filter((part) => part.trim())) await env.DB.prepare(statement).run();

  const signUp = await call("/api/auth/sign-up/email", { Origin: BASE }, { name: "Mia", email: "Mia@example.com", password: "correct horse battery" });
  cookie = signUp.headers.get("set-cookie")!.split(";")[0];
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
