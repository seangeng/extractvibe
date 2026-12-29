import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCredits, type Credits } from "~/lib/credits";
import { visitRequestId } from "~/lib/visit";
import type { Env } from "../env";
import { sha256Hex } from "../lib/crypto";
import worker from "../../workers/app";

vi.mock("../workflows/extract-brand", () => ({ ExtractBrandWorkflow: class {} }));
vi.mock("../durable-objects/job-progress", () => ({ JobProgressDO: class {} }));
vi.mock("@fingerprintiq/server/hono", () => ({ sentinel: () => (_: unknown, next: () => Promise<void>) => next() }));
vi.mock("~/lib/visit", () => ({ visitRequestId: vi.fn() }));

const BASE = "https://extractvibe.com";
const MIGRATIONS = new URL("../db/migrations/", import.meta.url);

let mf: Miniflare;
let env: Env;
/** What FingerprintIQ knows, by request ID. A number is an error with that status. */
let visits: Record<string, object | number>;
/** The accounts that visits were linked to. */
let linked: Record<string, string>;
let asked: number;

const fingerprintIQ = vi.fn(async (url: string, init: RequestInit) => {
  asked++;
  const [, id, use] = /\/v1\/events\/([^/]+)(\/use)?$/.exec(url)!;
  if (url.length > 2_000) return new Response("URI too long", { status: 414 });
  const visit = visits[id];
  if (typeof visit === "number") return new Response("down", { status: visit });
  if (!visit) return Response.json({ error: "Event not found" }, { status: 404 });
  if (!use) {
    linked[id] = JSON.parse(init.body as string).linkedId;
    return Response.json({ updated: true });
  }
  visits[id] = { ...visit, used: true };
  if ("used" in visit) return Response.json({ problem: "used", isBlocked: false }, { status: 409 });
  return Response.json({ requestId: id, ...visit });
});

/** A visit of this device, as its page would report it. Returns the request ID. */
function visitFrom(visitorId: string, { bot = false, lowEntropy = false } = {}): string {
  const id = crypto.randomUUID();
  visits[id] = {
    visitorId, timestamp: Date.now(), decision: null, verdicts: { bot: { result: bot } },
    identity: { method: "new", confidence: 1, lowEntropy },
  };
  return id;
}

async function call(path: string, headers: Record<string, string>, body?: unknown, method = body === undefined ? "GET" : "POST") {
  const waiting: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(BASE + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }),
    env,
    { waitUntil: (promise: Promise<unknown>) => void waiting.push(promise), passThroughOnException() {}, props: {} } as unknown as ExecutionContext
  );
  await Promise.all(waiting);
  return response;
}

let people = 0;
/** A real sign-up through Better Auth. */
async function signUp(ip = `203.0.113.${++people}`) {
  const response = await call("/api/auth/sign-up/email", { "cf-connecting-ip": ip, Origin: BASE }, {
    name: "Ada", email: `ada${++people}@example.com`, password: "correct horse battery",
  });
  const { user } = (await response.json()) as { user: { id: string } };
  return { id: user.id, headers: { Cookie: response.headers.get("set-cookie")!.split(";")[0] } };
}

type Person = Awaited<ReturnType<typeof signUp>>;
const read = async (person: Person) => (await call("/api/credits", person.headers)).json<Credits>();
const claim = async (person: Person, requestId?: unknown, more = {}) =>
  (await call("/api/credits", person.headers, { requestId, ...more })).json<Credits>();
const spend = (person: Person, credits: number) =>
  env.DB.prepare(`UPDATE credit SET balance = balance - ? WHERE "userId" = ?`).bind(credits, person.id).run();
const monthLater = async (...accounts: Person[]) => {
  for (const { id } of accounts) await env.DB.prepare(`UPDATE credit SET "resetAt" = datetime('now', '-1 minute') WHERE "userId" = ?`).bind(id).run();
  await worker.scheduled({} as ScheduledController, env, {} as ExecutionContext);
};

const full = { credits: 500, plan: "free", monthlyAllowance: 500 };
const limited = { credits: 25, plan: "free", monthlyAllowance: 25 };

async function migrate(files: string[]) {
  for (const file of files) {
    const sql = readFileSync(new URL(file, MIGRATIONS), "utf8").replace(/--.*$/gm, "");
    for (const statement of sql.split(";").filter((part) => part.trim())) await env.DB.prepare(statement).run();
  }
}

beforeAll(async () => {
  mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"], kvNamespaces: ["CACHE"] });
  env = {
    DB: await mf.getD1Database("DB"),
    CACHE: await mf.getKVNamespace("CACHE"),
    EXTRACT_BRAND: { create: async ({ id }: { id: string }) => ({ id }) },
    BETTER_AUTH_SECRET: "a-secret-of-at-least-32-characters",
    BETTER_AUTH_URL: BASE,
    ADMIN_USER_IDS: "",
  } as unknown as Env;

  const files = readdirSync(MIGRATIONS).sort();
  await migrate(files.filter((file) => file < "0004"));
  // People from before the device check: one uses the free plan, one pays, one never opened the dashboard.
  await env.DB.exec(`INSERT INTO "user" (id, name, email) VALUES ('old', 'Old', 'old@example.com'), ('paid', 'Paid', 'paid@example.com'), ('idle', 'Idle', 'idle@example.com')`);
  await env.DB.exec(`INSERT INTO credit ("userId", balance, plan, "monthlyAllowance") VALUES ('old', 123, 'free', 500), ('paid', 4000, 'starter', 5000)`);
  await migrate(files.filter((file) => file >= "0004"));
}, 60_000);

afterAll(() => mf.dispose());

beforeEach(() => {
  visits = {};
  linked = {};
  asked = 0;
  env.FINGERPRINTIQ_SECRET_KEY = "fiq_secret_test";
  vi.stubGlobal("fetch", fingerprintIQ);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("free credits once per device", () => {
  it("gives a new device 500 a month, and links the visit to the account", async () => {
    const person = await signUp();
    const requestId = visitFrom("device-new");
    expect(await claim(person, requestId)).toEqual({ ...full, note: null });
    expect(linked).toEqual({ [requestId]: person.id });
    await spend(person, 100);
    await monthLater(person);
    expect(await read(person)).toEqual(full);
  });

  it("gives a second account on the device 25, also next month", async () => {
    const [first, second] = [await signUp(), await signUp()];
    await claim(first, visitFrom("device-shared"));
    const requestId = visitFrom("device-shared");
    expect(await claim(second, requestId)).toEqual({ ...limited, note: "device_used" });
    expect(linked[requestId]).toBe(second.id);
    await monthLater(first, second);
    expect(await read(second)).toEqual(limited);
    expect(await read(first)).toEqual(full);
  });

  it("gives one of two accounts that ask at the same moment 500", async () => {
    const both = [await signUp(), await signUp()];
    const answers = await Promise.all(both.map((person) => claim(person, visitFrom("device-race"))));
    expect(answers.map(({ credits }) => credits).sort()).toEqual([25, 500]);
  });

  it("takes the device from FingerprintIQ, not from the request", async () => {
    await claim(await signUp(), visitFrom("device-mine"));
    expect(await claim(await signUp(), visitFrom("device-mine"), { visitorId: "device-made-up" })).toMatchObject(limited);
  });

  it("gives 500 when many devices look like this one, and saves no device", async () => {
    expect(await claim(await signUp(), visitFrom("device-common", { lowEntropy: true }))).toMatchObject(full);
    expect(await claim(await signUp(), visitFrom("device-common", { lowEntropy: true }))).toMatchObject(full);
    expect(await env.DB.prepare(`SELECT * FROM free_credit_device WHERE "visitorId" = 'device-common'`).first()).toBeNull();
  });

  it("gives a new account 500 when FingerprintIQ is down", async () => {
    const requestId = crypto.randomUUID();
    visits[requestId] = 503;
    expect(await claim(await signUp(), requestId)).toEqual({ ...full, note: null });
  });

  it("does not raise an account with 25 because FingerprintIQ is down", async () => {
    const person = await signUp();
    await claim(person);
    const requestId = crypto.randomUUID();
    visits[requestId] = 503;
    expect(await claim(person, requestId)).toMatchObject(limited);
  });

  it("gives every account 500 without a FingerprintIQ key, and asks nobody", async () => {
    env.FINGERPRINTIQ_SECRET_KEY = undefined;
    const person = await signUp();
    expect(await read(person)).toEqual(full);
    expect((await call("/api/extract", person.headers, { url: "https://example.com" })).status).toBe(202);
    expect(await read(person)).toEqual({ ...full, credits: 499 });
    expect(asked).toBe(0);
  });

  it.each([
    ["no request ID", undefined],
    ["an unknown request ID", crypto.randomUUID()],
    // FingerprintIQ would answer these with an error, and that must not count as an outage.
    ["a request ID that is too long", "a".repeat(20_000)],
    ["a broken request ID", "\ud800"],
    ["a request ID that is no text", { toString: "x" }],
  ])("gives 25 for %s", async (_, requestId) => {
    expect(await claim(await signUp(), requestId)).toEqual({ ...limited, note: "not_checked" });
  });

  it("does not accept the same visit twice", async () => {
    const requestId = visitFrom("device-replayed");
    await claim(await signUp(), requestId);
    expect(await claim(await signUp(), requestId)).toEqual({ ...limited, note: "not_checked" });
  });

  it("raises 25 to 500 once, however much was spent", async () => {
    const person = await signUp();
    await claim(person);
    await spend(person, 10);
    expect(await claim(person, visitFrom("device-late"))).toEqual({ ...full, credits: 490, note: null });
    await spend(person, 490);
    expect(await claim(person, visitFrom("device-other"))).toEqual({ ...full, credits: 0, note: null });
    expect(await env.DB.prepare(`SELECT * FROM free_credit_device WHERE "visitorId" = 'device-other'`).first()).toBeNull();
  });

  it("raises once when two pages ask at the same moment", async () => {
    const person = await signUp();
    await claim(person);
    await Promise.all([claim(person, visitFrom("device-tab")), claim(person, visitFrom("device-tab"))]);
    expect(await read(person)).toEqual(full);
  });

  it("gives a bot 25, and does not use up the device", async () => {
    expect(await claim(await signUp(), visitFrom("device-bot", { bot: true }))).toEqual({ ...limited, note: "not_checked" });
    expect(await claim(await signUp(), visitFrom("device-bot"))).toMatchObject(full);
  });

  it("starts at 25 when a new account extracts before its device was checked", async () => {
    const person = await signUp();
    await call("/api/extract", person.headers, { url: "https://example.com" });
    expect(await read(person)).toEqual({ ...limited, credits: 24 });
    expect(await claim(person, visitFrom("device-fast"))).toMatchObject({ ...full, credits: 499 });
  });
});

describe("accounts from before the device check", () => {
  const withKey = async (userId: string) => {
    await env.DB.prepare(`INSERT INTO api_key (id, "userId", name, "keyHash") VALUES (?1, ?1, 'key', ?2)`).bind(userId, await sha256Hex(`ev_${userId}`)).run();
    return { "x-api-key": `ev_${userId}` };
  };

  it("keep their credits with an API key", async () => {
    expect(await (await call("/api/credits", await withKey("old"))).json()).toEqual({ ...full, credits: 123 });
    expect(await (await call("/api/credits", await withKey("paid"))).json()).toEqual({ credits: 4000, plan: "starter", monthlyAllowance: 5000 });
    expect(await (await call("/api/credits", await withKey("idle"))).json()).toEqual(full);
    expect((await call("/api/extract", { "x-api-key": "ev_idle" }, { url: "https://example.com" })).status).toBe(202);
    expect(await (await call("/api/credits", { "x-api-key": "ev_idle" })).json()).toEqual({ ...full, credits: 499 });
    expect(asked).toBe(0);
  });

  it("are not checked in the dashboard", async () => {
    const person = await signUp();
    await env.DB.prepare(`INSERT INTO credit ("userId", balance, plan, "monthlyAllowance") VALUES (?, 7, 'free', 500)`).bind(person.id).run();
    expect(await claim(person, visitFrom("device-old"))).toEqual({ ...full, credits: 7, note: null });
    expect(asked).toBe(0);
  });

  it("cannot claim with an API key, so an agent account stays at 25", async () => {
    const agent = await call("/api/agent/bootstrap", { "cf-connecting-ip": "203.0.113.250" }, { agent_name: "helper" });
    const { api_key } = (await agent.json()) as { api_key: string };
    expect((await call("/api/credits", { "x-api-key": api_key }, { requestId: visitFrom("device-agent") })).status).toBe(403);
    expect(await (await call("/api/credits", { "x-api-key": api_key })).json()).toEqual(limited);
  });
});

describe("the dashboard", () => {
  /** The dashboard's own requests go to the Worker, with the cookie of this person. */
  function browserOf(person: Person) {
    const posts: unknown[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (url.startsWith("https://fingerprintiq.com")) return fingerprintIQ(url, init);
      const body = init.body === undefined ? undefined : JSON.parse(init.body as string);
      if (body) posts.push(body);
      return call(url, person.headers, body);
    });
    return posts;
  }

  // This is also the first page after signing up with GitHub or Google.
  it("sends its own visit for a new account, and only then", async () => {
    const person = await signUp();
    const posts = browserOf(person);
    const requestId = visitFrom("device-dashboard");
    vi.mocked(visitRequestId).mockResolvedValue(requestId);
    expect(await loadCredits()).toEqual({ ...full, note: null });
    expect(await loadCredits()).toEqual(full);
    expect(posts).toEqual([{ requestId }]);
  });

  it("tries again on the next page view after an ad blocker stopped the first", async () => {
    browserOf(await signUp());
    vi.mocked(visitRequestId).mockResolvedValueOnce(null);
    expect(await loadCredits()).toEqual({ ...limited, note: "not_checked" });
    vi.mocked(visitRequestId).mockResolvedValueOnce(visitFrom("device-unblocked"));
    expect(await loadCredits()).toEqual({ ...full, note: null });
  });
});

it("signs people in with the address that Cloudflare saw", async () => {
  const { id } = await signUp("198.51.100.7");
  const session = await env.DB.prepare(`SELECT "ipAddress" FROM session WHERE "userId" = ?`).bind(id).first();
  expect(session).toEqual({ ipAddress: "198.51.100.7" });
});

describe("a refusal is an answer, not a crash", () => {
  it("asks a stranger to sign in", async () => {
    for (const method of ["GET", "POST"]) {
      const response = await call("/api/credits", {}, method === "POST" ? {} : undefined, method);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Unauthorized" });
    }
  });

  it("says when to come back after too many requests", async () => {
    const person = await signUp();
    await read(person);
    const { keys } = await env.CACHE.list();
    for (const { name } of keys.filter(({ name }) => name.includes(person.id))) await env.CACHE.put(name, "100000");
    const response = await call("/api/credits", person.headers);
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await response.json()).toMatchObject({ error: "Rate limit exceeded" });
  });
});
