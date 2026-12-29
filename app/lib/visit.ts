const FINGERPRINTIQ_PUBLIC_KEY =
  "fiq_live_e6ec58cc2736f4694ce7e6f67b7391cc8e0ba1d0468b6cbe4c2c1f78502e608f";

let fingerprintClient: {
  identify: (options?: { tag?: unknown; timeout?: number }) => Promise<{ requestId: string }>;
} | null = null;

let lastVisit: Promise<string | null> = Promise.resolve(null);

async function identify(path: string): Promise<string> {
  const { default: FingerprintIQ } = await import("@fingerprintiq/js");
  fingerprintClient ??= new FingerprintIQ({
    apiKey: FINGERPRINTIQ_PUBLIC_KEY,
    detectWallets: false,
    // A signed ID in the browser, except where people must agree first, such as the EU and the UK.
    persistence: "auto",
    timeout: 5_000,
  });
  const { requestId } = await fingerprintClient.identify({
    tag: {
      app: "extractvibe",
      surface: "web",
      path,
    },
    timeout: 5_000,
  });
  return requestId;
}

/** Tell FingerprintIQ about this page view. It must never affect the app, so a failure is silent. */
export function identifyPage(path: string): void {
  lastVisit = identify(path).catch(() => null);
}

/** The request ID of the last page view, or null when something stopped it, such as an ad blocker. */
export function visitRequestId(): Promise<string | null> {
  return lastVisit;
}
