/** RogerIQ, our support chat. Only for the browser: call nothing here while rendering on the server. */
import type { MouseEvent } from "react";

type RogerIQ = (command: string, ...values: unknown[]) => unknown;

declare global {
  interface Window {
    RogerIQ?: RogerIQ;
    RogerIQReadyQueue?: unknown[][];
  }
}

const CHAT_PROJECT = "prj_f2560rmkwdzqzqce";
const CHAT_SCRIPT = "https://api.rogeriq.com/widget/v1/rogeriq.js";

/** The same message form as in the chat, on a page of its own. */
export const MESSAGE_FORM = "https://rogeriq.com/f/form_2i1h8hmd9ffrpvx0";

export interface Customer {
  name: string;
  email: string;
}

let customer: Customer | null = null;
let ready = false;
let open = false;
let running = false;

/**
 * No chat on a copy that somebody else hosts: their visitors would write to us. None at an address with a claim
 * token either, also when it is the page to return to after signing in: the chat sends us the address.
 */
const isOff = (path: string) =>
  window.location.hostname !== "extractvibe.com" || /(\/|%2F)claim(\/|%2F)/i.test(path);

/** Runs the chat on every page except those. Takes the path with its query. */
export function showChat(path: string): void {
  if (isOff(path)) {
    if (running) window.RogerIQ?.("destroy");
    running = ready = open = false;
    return;
  }
  if (running) return;
  running = true;
  if (!window.RogerIQ) loadChat();
  window.RogerIQ?.("init", { projectId: CHAT_PROJECT, color: "#e85d04", theme: "light", position: "bottom-right" });
}

/** Adds the script once, after the page has loaded. */
function loadChat(): void {
  window.RogerIQ = (...call) => {
    (window.RogerIQReadyQueue ??= []).push(call);
  };
  window.RogerIQ("on", "ready", () => {
    ready = true;
  });
  // Who is signed in leaves the page only once they open the chat.
  window.RogerIQ("on", "open", () => {
    open = true;
    void identify();
  });
  window.RogerIQ("on", "close", () => {
    open = false;
  });

  const addScript = () => {
    const script = document.createElement("script");
    script.async = true;
    script.src = CHAT_SCRIPT;
    document.body.appendChild(script);
  };
  if (document.readyState === "complete") addScript();
  else window.addEventListener("load", addScript, { once: true });
}

export function setCustomer(next: Customer | null): void {
  customer = next;
  if (open) void identify();
}

/** Our server's proof of who is signed in. Without one the chat still works. */
async function fetchSignature(): Promise<string | undefined> {
  try {
    const response = await fetch("/api/support-signature", { signal: AbortSignal.timeout(2000) });
    const { signature } = (await response.json()) as { signature?: string | null };
    return signature ?? undefined;
  } catch {
    return undefined;
  }
}

async function identify(): Promise<void> {
  const email = customer?.email;
  if (!email) return;
  const signature = await fetchSignature();
  // Meanwhile they may have closed the chat or signed out, or somebody else may have signed in.
  if (open && customer?.email === email) window.RogerIQ?.("identify", { ...customer, signature });
}

/** For links to MESSAGE_FORM: opens the form in the chat, or follows the link when the chat isn't there. */
export function openMessageForm(event: MouseEvent): void {
  if (!ready || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  window.RogerIQ?.("navigate", "/ask/message");
}

/** On sign-out: ends the conversation and removes it from this browser, for the next person at it. */
export function leaveChat(): Promise<void> {
  customer = null;
  if (!ready) {
    // The chat's script isn't there yet, or was blocked. An earlier visit may still have left its keys.
    try {
      for (const key of [`rogeriq_session_${CHAT_PROJECT}`, "riq_device_token", "riq_fp"]) localStorage.removeItem(key);
    } catch {
      // Storage is blocked, so there is nothing to remove.
    }
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, 1500);
    window.RogerIQ?.("once", "logout", () => resolve());
    window.RogerIQ?.("logout", { endActiveChat: true, clearMessages: true });
  });
}
