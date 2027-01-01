export interface Env {
  // Cloudflare bindings
  DB: D1Database;
  CACHE: KVNamespace;
  R2_BUCKET: R2Bucket;
  BROWSER: Fetcher;

  // Durable Objects
  JOB_PROGRESS: DurableObjectNamespace;

  // Workflows
  EXTRACT_BRAND: Workflow;

  // Secrets (set via wrangler secret put)
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  // Required for voice, vibe, brand-kit discovery and DESIGN.md prose.
  OPENROUTER_API_KEY: string;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  FINGERPRINTIQ_SECRET_KEY?: string;
  ROGERIQ_WIDGET_SECRET?: string;

  // Optional: Stripe self-serve billing
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_STARTER?: string;
  STRIPE_PRICE_PRO?: string;
  STRIPE_PORTAL_CONFIGURATION_ID?: string;

  // Optional integrations
  SERPER_API_KEY?: string;
  // Vars (set in wrangler.jsonc)
  ADMIN_USER_IDS: string;
}
