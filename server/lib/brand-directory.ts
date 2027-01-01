import type { Env } from "../env";
import type { ExtractVibeBrandKit } from "../schema/v1";
import { isIndexableSitemapDomain } from "./sitemap-filter";
import {
  BRAND_CATEGORIES,
  CURATED_BRANDS,
  type BrandCategory,
  type CuratedBrand,
} from "../../app/lib/curated-brands";

export type DirectoryCategory = BrandCategory | "Web & SaaS";

export const ALL_DIRECTORY_CATEGORIES: DirectoryCategory[] = [
  ...BRAND_CATEGORIES,
  "Web & SaaS",
];

export const DIRECTORY_LETTERS = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
  "#",
] as const;

export const DIRECTORY_CACHE_KEY = "directory:brands:v1";
const DIRECTORY_CACHE_TTL = 600; // 10 minutes
export const DEFAULT_DIRECTORY_PAGE_SIZE = 72;

export interface DirectoryBrandEntry {
  domain: string;
  name: string;
  category: DirectoryCategory;
  letter: string;
  featured: boolean;
  primaryFont?: string;
  colors?: string[];
  summary?: string;
  qualityScore?: number | null;
  completedAt?: string | null;
}

export interface DirectoryPageResult {
  items: DirectoryBrandEntry[];
  totalFiltered: number;
  totalAll: number;
  page: number;
  totalPages: number;
  pageSize: number;
  letterCounts: Record<string, number>;
  categoryCounts: Record<DirectoryCategory, number>;
}

const CURATED_BY_DOMAIN = new Map<string, CuratedBrand>(
  CURATED_BRANDS.map((brand) => [normalizeDirectoryDomain(brand.domain), brand])
);

const AI_DOMAIN_TOKENS = [
  "openai", "anthropic", "claude", "perplexity", "cursor", "elevenlabs",
  "mistral", "cohere", "hugging", "huggingface", "replicate", "runway",
  "midjourney", "deepmind", "groq", "together", "deepseek", "windsurf",
  "lovable", "cognition", "devin", "character", "pika", "suno", "udio",
  "stability", "scale", "xai", "fireworks", "modal", "baseten", "v0",
  "langchain", "llamaindex", "weights", "wandb", "ollama", "lmstudio",
];

const DEV_DOMAIN_TOKENS = [
  "github", "gitlab", "vercel", "netlify", "cloudflare", "supabase",
  "linear", "raycast", "resend", "posthog", "sentry", "datadog", "clerk",
  "auth0", "twilio", "algolia", "elastic", "docker", "kubernetes",
  "terraform", "pulumi", "render", "railway", "heroku", "digitalocean",
  "postman", "insomnia", "jetbrains", "prisma", "drizzle", "neon",
  "planetscale", "turso", "upstash", "convex", "workos", "stytch",
  "launchdarkly", "amplitude", "mixpanel", "segment", "grafana",
  "pagerduty", "snyk", "circleci", "buildkite", "astro", "svelte",
  "nextjs", "tailwind", "radix", "shadcn", "storybook", "chromatic",
  "deno", "bun", "npm", "fly", "hetzner", "linode", "fastly", "akamai",
  "retool", "temporal", "inngest", "trigger", "mintlify", "readme",
  "gitbook", "docusaurus", "vite", "vitest", "eslint", "prettier",
];

const DESIGN_DOMAIN_TOKENS = [
  "figma", "framer", "webflow", "notion", "canva", "adobe", "sketch",
  "miro", "loom", "dribbble", "behance", "unsplash", "pexels", "awwwards",
  "mobbin", "spline", "rive", "lottie", "pitch", "gamma", "readymag",
  "squarespace", "wix", "fonts", "type", "icon", "vector", "design",
  "studio", "creative", "coda", "airtable", "whimsical", "excalidraw",
  "tldraw", "penpot", "zeplin", "abstract", "invision", "proto",
];

const COMMERCE_FINTECH_TOKENS = [
  "stripe", "shopify", "zapier", "plaid", "ramp", "brex", "mercury",
  "wise", "revolut", "robinhood", "coinbase", "kraken", "square",
  "paypal", "klarna", "affirm", "adyen", "paddle", "lemonsqueezy",
  "gumroad", "hubspot", "salesforce", "intercom", "zendesk", "attio",
  "gong", "gusto", "rippling", "deel", "carta", "chase", "amex",
  "visa", "mastercard", "fintech", "checkout", "commerce", "billing",
  "payments", "bank", "shop", "store", "pay", "finance", "wealth",
  "mercury", "monzo", "nubank", "chime", "sofi", "venmo", "cashapp",
];

const CONSUMER_MEDIA_TOKENS = [
  "apple", "google", "meta", "netflix", "spotify", "airbnb", "uber",
  "lyft", "doordash", "instacart", "discord", "slack", "reddit", "twitch",
  "youtube", "tiktok", "instagram", "pinterest", "snapchat", "whatsapp",
  "telegram", "signal", "nytimes", "wsj", "bloomberg", "theverge",
  "techcrunch", "wired", "substack", "medium", "beehiiv", "ghost",
  "duolingo", "strava", "peloton", "nike", "adidas", "patagonia", "ikea",
  "target", "walmart", "amazon", "ebay", "etsy", "booking", "expedia",
  "tesla", "rivian", "bmw", "porsche", "hulu", "disney", "max", "espn",
  "cnn", "bbc", "guardian", "forbes", "economist", "reuters", "axios",
];

export function normalizeDirectoryDomain(rawDomain: string): string {
  return rawDomain.trim().toLowerCase().replace(/^www\./, "");
}

export function getLetterBucket(domain: string): string {
  const first = domain.charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : "#";
}

export function formatDomainDisplayName(domain: string): string {
  const normalized = normalizeDirectoryDomain(domain);
  const curated = CURATED_BY_DOMAIN.get(normalized);
  if (curated) return curated.name;

  const parts = normalized.split(".");
  // For multi-part TLDs like example.co.uk, pick the registrable label
  const root =
    parts.length >= 3 && parts[parts.length - 2].length <= 3
      ? parts[parts.length - 3]
      : parts.length >= 2
      ? parts[parts.length - 2]
      : parts[0];

  const base = root || normalized;
  return base
    .split(/[-_]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

export function inferBrandCategory(domain: string): DirectoryCategory {
  const normalized = normalizeDirectoryDomain(domain);
  const curated = CURATED_BY_DOMAIN.get(normalized);
  if (curated) return curated.category;

  const labels = normalized.split(".").flatMap((part) => part.split("-"));
  const tld = normalized.split(".").pop() || "";

  if (tld === "ai" || labels.some((tok) => AI_DOMAIN_TOKENS.includes(tok))) {
    return "AI & LLMs";
  }
  if (tld === "dev" || labels.some((tok) => DEV_DOMAIN_TOKENS.includes(tok))) {
    return "Developer Tools";
  }
  if (labels.some((tok) => DESIGN_DOMAIN_TOKENS.includes(tok))) {
    return "Design & Creative";
  }
  if (labels.some((tok) => COMMERCE_FINTECH_TOKENS.includes(tok))) {
    return "Commerce & Fintech";
  }
  if (labels.some((tok) => CONSUMER_MEDIA_TOKENS.includes(tok))) {
    return "Consumer & Media";
  }
  return "Web & SaaS";
}

function buildEntry(
  rawDomain: string,
  meta?: { qualityScore?: number | null; completedAt?: string | null }
): DirectoryBrandEntry | null {
  const domain = normalizeDirectoryDomain(rawDomain);
  if (!isIndexableSitemapDomain(domain)) return null;

  const curated = CURATED_BY_DOMAIN.get(domain);
  if (curated) {
    return {
      domain,
      name: curated.name,
      category: curated.category,
      letter: getLetterBucket(domain),
      featured: true,
      primaryFont: curated.primaryFont,
      colors: curated.colors,
      summary: curated.summary,
      qualityScore: meta?.qualityScore ?? null,
      completedAt: meta?.completedAt ?? null,
    };
  }

  return {
    domain,
    name: formatDomainDisplayName(domain),
    category: inferBrandCategory(domain),
    letter: getLetterBucket(domain),
    featured: false,
    qualityScore: meta?.qualityScore ?? null,
    completedAt: meta?.completedAt ?? null,
  };
}

/**
 * Returns every clean, indexable domain with at least one completed extraction in D1.
 * Used by sitemap.xml so only real, valid extracted domains are advertised.
 */
export async function listSitemapBrandDomains(env: Env): Promise<string[]> {
  try {
    const result = await env.DB.prepare(
      `SELECT DISTINCT domain FROM extraction WHERE status = 'complete' ORDER BY domain ASC LIMIT 2000`
    ).all<{ domain: string }>();

    const seen = new Set<string>();
    const domains: string[] = [];

    for (const row of result.results || []) {
      const normalized = normalizeDirectoryDomain(row.domain || "");
      if (!normalized || seen.has(normalized)) continue;
      if (!isIndexableSitemapDomain(normalized)) continue;
      seen.add(normalized);
      domains.push(normalized);
    }

    domains.sort((a, b) => a.localeCompare(b));
    return domains;
  } catch {
    return [];
  }
}

/**
 * Returns all valid, indexable brands for the /brands directory and internal link graph.
 * Merges D1 completed extractions with the Featured 24 curated brands, strictly enforcing
 * the NSFW/adult/private blocklist and caching the result in KV.
 */
export async function listDirectoryBrands(env: Env): Promise<DirectoryBrandEntry[]> {
  try {
    const cached = await env.CACHE.get(DIRECTORY_CACHE_KEY, "json");
    if (Array.isArray(cached) && cached.length > 0) {
      return (cached as DirectoryBrandEntry[]).filter((entry) =>
        isIndexableSitemapDomain(entry.domain)
      );
    }
  } catch {
    // Non-fatal: fall through to D1 query
  }

  const byDomain = new Map<string, DirectoryBrandEntry>();

  // Seed with Featured 24 curated brands so they are always represented
  for (const curated of CURATED_BRANDS) {
    const entry = buildEntry(curated.domain);
    if (entry) {
      byDomain.set(entry.domain, entry);
    }
  }

  // Merge all valid completed extractions from D1
  try {
    const result = await env.DB.prepare(
      `SELECT domain,
              MAX("qualityScore") AS qualityScore,
              MAX("completedAt") AS completedAt
       FROM extraction
       WHERE status = 'complete'
       GROUP BY domain
       ORDER BY domain ASC
       LIMIT 2000`
    ).all<{
      domain: string;
      qualityScore: number | null;
      completedAt: string | null;
    }>();

    for (const row of result.results || []) {
      const entry = buildEntry(row.domain || "", {
        qualityScore: row.qualityScore,
        completedAt: row.completedAt,
      });
      if (!entry) continue;

      const existing = byDomain.get(entry.domain);
      if (!existing) {
        byDomain.set(entry.domain, entry);
      } else {
        byDomain.set(entry.domain, {
          ...existing,
          qualityScore:
            Math.max(existing.qualityScore ?? -1, entry.qualityScore ?? -1) >= 0
              ? Math.max(existing.qualityScore ?? 0, entry.qualityScore ?? 0)
              : existing.qualityScore,
          completedAt:
            entry.completedAt &&
            (!existing.completedAt || entry.completedAt > existing.completedAt)
              ? entry.completedAt
              : existing.completedAt,
        });
      }
    }
  } catch {
    // Non-fatal: fall back to curated list if D1 is temporarily unavailable
  }

  const entries = Array.from(byDomain.values()).sort((a, b) =>
    a.domain.localeCompare(b.domain)
  );

  try {
    await env.CACHE.put(DIRECTORY_CACHE_KEY, JSON.stringify(entries), {
      expirationTtl: DIRECTORY_CACHE_TTL,
    });
  } catch {
    // Non-fatal
  }

  return entries;
}

export function paginateDirectoryBrands(
  brands: DirectoryBrandEntry[],
  options: {
    category?: string | null;
    letter?: string | null;
    query?: string | null;
    page?: number | null;
    pageSize?: number;
  } = {}
): DirectoryPageResult {
  const safeBrands = brands.filter((b) => isIndexableSitemapDomain(b.domain));
  const pageSize = Math.max(1, options.pageSize ?? DEFAULT_DIRECTORY_PAGE_SIZE);

  // Compute global facet counts across all valid brands
  const letterCounts: Record<string, number> = {};
  for (const letter of DIRECTORY_LETTERS) {
    letterCounts[letter] = 0;
  }
  const categoryCounts: Record<DirectoryCategory, number> = {
    "AI & LLMs": 0,
    "Developer Tools": 0,
    "Design & Creative": 0,
    "Commerce & Fintech": 0,
    "Consumer & Media": 0,
    "Web & SaaS": 0,
  };

  for (const brand of safeBrands) {
    letterCounts[brand.letter] = (letterCounts[brand.letter] || 0) + 1;
    categoryCounts[brand.category] = (categoryCounts[brand.category] || 0) + 1;
  }

  const activeCategory =
    options.category &&
    ALL_DIRECTORY_CATEGORIES.includes(options.category as DirectoryCategory)
      ? (options.category as DirectoryCategory)
      : null;

  const normalizedLetter = options.letter?.trim().toUpperCase() || null;
  const activeLetter =
    normalizedLetter &&
    (DIRECTORY_LETTERS as readonly string[]).includes(normalizedLetter)
      ? normalizedLetter
      : null;

  const q = options.query?.trim().toLowerCase() || "";

  const filtered = safeBrands.filter((brand) => {
    if (activeCategory && brand.category !== activeCategory) return false;
    if (activeLetter && brand.letter !== activeLetter) return false;
    if (q) {
      const hay = [
        brand.domain,
        brand.name,
        brand.category,
        brand.primaryFont || "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const rawPage = Number(options.page) || 1;
  const page = Math.max(1, Math.min(totalPages, Math.floor(rawPage)));
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return {
    items,
    totalFiltered,
    totalAll: safeBrands.length,
    page,
    totalPages,
    pageSize,
    letterCounts,
    categoryCounts,
  };
}

function hashDomain(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Selects 6-8 deterministic related brand kits for any /brand/:domain page.
 * Combines:
 *   1. Comparable brands mentioned in vibe synthesis (if present in the clean pool)
 *   2. Deterministic same-category curated/authority peers
 *   3. Cyclic small-world ring neighbors over the full sorted directory so EVERY
 *      valid extracted brand receives incoming links (zero orphan pages).
 */
export function getDeterministicRelatedBrands(
  currentDomain: string,
  allBrands: DirectoryBrandEntry[],
  options: { count?: number; comparableNames?: string[] } = {}
): DirectoryBrandEntry[] {
  const count = Math.max(6, Math.min(8, options.count ?? 8));
  const normalized = normalizeDirectoryDomain(currentDomain);

  // Deduplicate and enforce NSFW blocklist
  const poolMap = new Map<string, DirectoryBrandEntry>();
  for (const brand of allBrands) {
    const d = normalizeDirectoryDomain(brand.domain);
    if (!isIndexableSitemapDomain(d)) continue;
    if (!poolMap.has(d)) {
      poolMap.set(d, { ...brand, domain: d });
    }
  }
  // Ensure curated brands exist in fallback scenarios
  if (poolMap.size < count + 1) {
    for (const curated of CURATED_BRANDS) {
      const entry = buildEntry(curated.domain);
      if (entry && !poolMap.has(entry.domain)) {
        poolMap.set(entry.domain, entry);
      }
    }
  }

  const sortedPool = Array.from(poolMap.values()).sort((a, b) =>
    a.domain.localeCompare(b.domain)
  );
  const currentEntry = poolMap.get(normalized);
  const currentCategory = currentEntry?.category ?? inferBrandCategory(normalized);
  const seed = hashDomain(normalized);

  const selected: DirectoryBrandEntry[] = [];
  const picked = new Set<string>([normalized]);

  const tryAdd = (entry: DirectoryBrandEntry | undefined): boolean => {
    if (!entry) return false;
    if (picked.has(entry.domain)) return false;
    if (!isIndexableSitemapDomain(entry.domain)) return false;
    picked.add(entry.domain);
    selected.push(entry);
    return true;
  };

  // 1. Up to 2 direct matches from extracted vibe.comparableBrands
  if (options.comparableNames && options.comparableNames.length > 0) {
    let matched = 0;
    for (const rawName of options.comparableNames) {
      if (matched >= 2 || selected.length >= count) break;
      const needle = rawName.trim().toLowerCase();
      if (!needle) continue;
      const match = sortedPool.find(
        (b) =>
          !picked.has(b.domain) &&
          (b.name.toLowerCase() === needle ||
            b.domain === needle ||
            b.domain.startsWith(`${needle}.`))
      );
      if (tryAdd(match)) matched++;
    }
  }

  // 2. Cyclic small-world ring neighbors over the full sorted directory (4 slots)
  // Guarantees every brand in the directory gets incoming links from sibling pages.
  if (sortedPool.length > 1) {
    let currentIdx = sortedPool.findIndex((b) => b.domain === normalized);
    if (currentIdx === -1) {
      currentIdx = seed % sortedPool.length;
    }
    const ringOffsets = [1, 2, 7, 23, 53, 3, 11, 29];
    let ringAdded = 0;
    const ringTarget = Math.min(4, count - selected.length);
    for (const offset of ringOffsets) {
      if (ringAdded >= ringTarget || selected.length >= count) break;
      const candidate = sortedPool[(currentIdx + offset) % sortedPool.length];
      if (tryAdd(candidate)) ringAdded++;
    }
  }

  // 3. Same-category curated / featured peers (deterministically rotated)
  const sameCategoryFeatured = sortedPool.filter(
    (b) => b.featured && b.category === currentCategory && !picked.has(b.domain)
  );
  if (sameCategoryFeatured.length > 0) {
    const startIdx = seed % sameCategoryFeatured.length;
    for (let i = 0; i < sameCategoryFeatured.length && selected.length < count; i++) {
      tryAdd(sameCategoryFeatured[(startIdx + i) % sameCategoryFeatured.length]);
    }
  }

  // 4. Same-category non-featured brands (deterministically rotated)
  const sameCategoryOther = sortedPool.filter(
    (b) => !b.featured && b.category === currentCategory && !picked.has(b.domain)
  );
  if (sameCategoryOther.length > 0) {
    const startIdx = seed % sameCategoryOther.length;
    for (let i = 0; i < sameCategoryOther.length && selected.length < count; i++) {
      tryAdd(sameCategoryOther[(startIdx + i) % sameCategoryOther.length]);
    }
  }

  // 5. Fallback to deterministic rotation across remaining curated brands, then full pool
  const remainingFeatured = sortedPool.filter(
    (b) => b.featured && !picked.has(b.domain)
  );
  if (remainingFeatured.length > 0) {
    const startIdx = seed % remainingFeatured.length;
    for (let i = 0; i < remainingFeatured.length && selected.length < count; i++) {
      tryAdd(remainingFeatured[(startIdx + i) % remainingFeatured.length]);
    }
  }

  if (selected.length < count) {
    const remainingAll = sortedPool.filter((b) => !picked.has(b.domain));
    const startIdx = remainingAll.length > 0 ? seed % remainingAll.length : 0;
    for (let i = 0; i < remainingAll.length && selected.length < count; i++) {
      tryAdd(remainingAll[(startIdx + i) % remainingAll.length]);
    }
  }

  return selected.slice(0, count);
}

/**
 * Schema.org Dataset JSON-LD for an individual /brand/:domain page.
 */
export function buildBrandDatasetJsonLd(
  domain: string,
  kit: ExtractVibeBrandKit | null,
  brandName: string
): Record<string, unknown> {
  const normalized = normalizeDirectoryDomain(domain);
  const label = brandName || formatDomainDisplayName(normalized);
  const fontNames = (kit?.typography?.families || [])
    .map((f) => f.name)
    .filter(Boolean)
    .slice(0, 4);
  const keywords = [
    `${label} design system`,
    `${label} brand guidelines`,
    `${normalized} color palette`,
    `${normalized} typography`,
    "DESIGN.md",
    "W3C design tokens",
    ...fontNames,
  ];

  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: `${label} (${normalized}) Brand Kit and Design System`,
    description: `Extracted design system tokens for ${normalized}: hex color palette, typography scale, brand voice analysis, Tailwind v4 theme, CSS variables, W3C design tokens, and DESIGN.md specification.`,
    url: `https://extractvibe.com/brand/${normalized}`,
    identifier: normalized,
    isAccessibleForFree: true,
    license: "https://opensource.org/licenses/MIT",
    creator: {
      "@type": "Organization",
      name: "ExtractVibe",
      url: "https://extractvibe.com",
    },
    keywords,
    distribution: [
      {
        "@type": "DataDownload",
        encodingFormat: "application/json",
        contentUrl: `https://extractvibe.com/api/brand/${normalized}`,
      },
      {
        "@type": "DataDownload",
        encodingFormat: "text/markdown",
        contentUrl: `https://extractvibe.com/api/brand/${normalized}/design.md`,
      },
      {
        "@type": "DataDownload",
        encodingFormat: "text/css",
        contentUrl: `https://extractvibe.com/api/brand/${normalized}/export/tailwind`,
      },
      {
        "@type": "DataDownload",
        encodingFormat: "text/css",
        contentUrl: `https://extractvibe.com/api/brand/${normalized}/export/css`,
      },
      {
        "@type": "DataDownload",
        encodingFormat: "application/json",
        contentUrl: `https://extractvibe.com/api/brand/${normalized}/export/tokens`,
      },
    ],
  };
}

/**
 * Schema.org SoftwareApplication JSON-LD for ExtractVibe on brand pages.
 */
export function buildBrandSoftwareAppJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "ExtractVibe",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    url: "https://extractvibe.com",
    description:
      "Open-source brand intelligence engine that extracts color palettes, typography scales, brand voice, Tailwind v4 themes, W3C design tokens, and DESIGN.md files from any website.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  };
}

/**
 * Schema.org BreadcrumbList JSON-LD for /brand/:domain pages.
 */
export function buildBrandBreadcrumbJsonLd(
  domain: string,
  brandName: string
): Record<string, unknown> {
  const normalized = normalizeDirectoryDomain(domain);
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://extractvibe.com",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Brand Directory",
        item: "https://extractvibe.com/brands",
      },
      {
        "@type": "ListItem",
        position: 3,
        name: brandName || normalized,
        item: `https://extractvibe.com/brand/${normalized}`,
      },
    ],
  };
}

/**
 * Schema.org CollectionPage + ItemList JSON-LD for /brands directory pages.
 */
export function buildDirectoryCollectionJsonLd(
  items: DirectoryBrandEntry[],
  page: number,
  pageSize: number,
  totalAll: number
): Record<string, unknown> {
  const startPos = (page - 1) * pageSize + 1;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name:
      page > 1
        ? `ExtractVibe Brand Kit Directory (Page ${page})`
        : "ExtractVibe Brand Kit and Design System Directory",
    description: `Browse ${totalAll} extracted brand kits, color palettes, typography scales, Tailwind v4 themes, and DESIGN.md specifications.`,
    url:
      page > 1
        ? `https://extractvibe.com/brands?page=${page}`
        : "https://extractvibe.com/brands",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: totalAll,
      itemListElement: items.map((brand, idx) => ({
        "@type": "ListItem",
        position: startPos + idx,
        name: `${brand.name} (${brand.domain})`,
        url: `https://extractvibe.com/brand/${brand.domain}`,
      })),
    },
  };
}
