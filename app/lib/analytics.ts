declare global {
  interface Window {
    fiqSite?: {
      track: (event: string, label?: string) => void;
    };
  }
}

/**
 * Send a cookieless conversion or product event through FingerprintIQ site.js.
 * Fails silently when running on the server or when the script is blocked.
 */
export function trackSiteEvent(event: string, label?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.fiqSite?.track(event, label);
  } catch {
    // Analytics must never interrupt user actions.
  }
}
