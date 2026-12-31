/**
 * Domain filter for public sitemap.xml generation.
 * Excludes adult/NSFW, gambling spam, malformed hostnames, and private hosts
 * so user-submitted junk extractions never pollute Search Console index quality.
 */

const BLOCKED_EXACT_DOMAINS = new Set([
  "xnxx.com",
  "xvideos.com",
  "xhamster.com",
  "pornhub.com",
  "redtube.com",
  "youporn.com",
  "tube8.com",
  "spankbang.com",
  "chaturbate.com",
  "onlyfans.com",
  "brazzers.com",
  "stripchat.com",
  "cam4.com",
  "livejasmin.com",
  "bongacams.com",
  "eporner.com",
  "tnaflix.com",
  "beeg.com",
  "hentaihaven.xxx",
  "rule34.xxx",
]);

const BLOCKED_DOMAIN_PATTERNS: RegExp[] = [
  /(?:^|[.-])(porn|xxx|xnxx|xvideos|xhamster|hentai|nsfw|sex|nude|escort|camgirl|adult|erotic)(?:$|[.-])/i,
  /\.xxx$/i,
  /\.adult$/i,
  /\.porn$/i,
  /\.sex$/i,
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/i,
];

export function isIndexableSitemapDomain(rawDomain: string): boolean {
  const domain = rawDomain.trim().toLowerCase().replace(/^www\./, "");
  if (!domain || domain.length > 253) return false;
  if (!domain.includes(".")) return false;
  if (!/^[a-z0-9.-]+$/.test(domain)) return false;
  if (domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) return false;
  if (BLOCKED_EXACT_DOMAINS.has(domain)) return false;
  for (const pattern of BLOCKED_DOMAIN_PATTERNS) {
    if (pattern.test(domain)) return false;
  }
  return true;
}
