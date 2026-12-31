import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const load = () => import("~/lib/support-chat");
const settled = () => new Promise((resolve) => setTimeout(resolve));

function browser(hostname = "extractvibe.com") {
  const scripts: string[] = [];
  const onLoad: (() => void)[] = [];
  const win = {
    location: { hostname },
    addEventListener: (_: string, run: () => void) => onLoad.push(run),
    RogerIQReadyQueue: [] as unknown[][],
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    readyState: "interactive",
    createElement: () => ({}),
    body: { appendChild: (script: { src: string }) => scripts.push(script.src) },
  });
  const calls = () => win.RogerIQReadyQueue;
  return {
    scripts,
    calls,
    commands: () => calls().map((call) => call[0]).filter((name) => name !== "on"),
    say: (event: string) =>
      calls().filter((call) => call[0] === "on" && call[1] === event).forEach((call) => (call[2] as () => void)()),
    load: () => onLoad.forEach((run) => run()),
  };
}

describe("support chat", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("adds the script once, after the page has loaded", async () => {
    const page = browser();
    const chat = await load();
    chat.showChat("/");
    chat.showChat("/pricing");
    expect(page.scripts).toHaveLength(0);
    page.load();
    expect(page.scripts).toEqual(["https://api.rogeriq.com/widget/v1/rogeriq.js"]);
    expect(page.commands()).toEqual(["init"]);
  });

  it("does not run on a copy that somebody else hosts", async () => {
    const page = browser("brands.example.com");
    const chat = await load();
    chat.showChat("/");
    page.load();
    expect(page.scripts).toHaveLength(0);
    expect(page.commands()).toEqual([]);
  });

  it("stays off addresses with a claim token", async () => {
    const page = browser();
    const chat = await load();
    for (const path of ["/claim/abc", "/sign-in?redirect=/claim/abc", "/sign-in?redirect=%2Fclaim%2Fabc"]) chat.showChat(path);
    page.load();
    expect(page.scripts).toHaveLength(0);

    chat.showChat("/dashboard");
    chat.showChat("/claim/abc");
    chat.showChat("/dashboard");
    expect(page.commands()).toEqual(["init", "destroy", "init"]);
  });

  it("says who is signed in only once the chat is open", async () => {
    const page = browser();
    const chat = await load();
    chat.showChat("/");
    const fetch = vi.fn(async () => Response.json({ signature: "abc" }));
    vi.stubGlobal("fetch", fetch);
    chat.setCustomer({ name: "Mia", email: "mia@example.com" });
    expect(page.commands()).toEqual(["init"]);
    expect(fetch).not.toHaveBeenCalled();
    page.say("open");
    await settled();
    expect(page.calls().at(-1)).toEqual(["identify", { name: "Mia", email: "mia@example.com", signature: "abc" }]);
  });

  it("says who is signed in without a signature when the server gives none", async () => {
    const page = browser();
    const chat = await load();
    chat.showChat("/");
    chat.setCustomer({ name: "Mia", email: "mia@example.com" });
    for (const answer of [async () => Response.json({ signature: null }), async () => new Response("down", { status: 500 }), () => Promise.reject(new Error("offline"))]) {
      vi.stubGlobal("fetch", answer);
      page.say("open");
      await settled();
      expect(page.calls().pop()).toEqual(["identify", { name: "Mia", email: "mia@example.com" }]);
    }
  });

  it("drops a signature that arrives after they signed out or somebody else signed in", async () => {
    const page = browser();
    vi.stubGlobal("localStorage", { removeItem: () => {} });
    const answers: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => answers.push(resolve)));
    const chat = await load();
    chat.showChat("/");
    chat.setCustomer({ name: "Mia", email: "mia@example.com" });
    page.say("open");
    chat.setCustomer({ name: "Ben", email: "ben@example.com" });
    answers[1](Response.json({ signature: "ben" }));
    answers[0](Response.json({ signature: "mia" }));
    await settled();
    expect(page.commands()).toEqual(["init", "identify"]);
    expect(page.calls().at(-1)).toEqual(["identify", { name: "Ben", email: "ben@example.com", signature: "ben" }]);

    page.say("open");
    await chat.leaveChat();
    answers[2](Response.json({ signature: "ben" }));
    await settled();
    expect(page.commands()).toEqual(["init", "identify"]);
  });

  it("forgets the conversation on sign-out, even before the chat is there", async () => {
    browser();
    const removed: string[] = [];
    vi.stubGlobal("localStorage", { removeItem: (key: string) => removed.push(key) });
    const chat = await load();
    chat.showChat("/");
    await chat.leaveChat();
    expect(removed).toEqual(["rogeriq_session_prj_f2560rmkwdzqzqce", "riq_device_token", "riq_fp"]);
  });
});
