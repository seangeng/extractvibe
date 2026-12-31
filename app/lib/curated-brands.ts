export type BrandCategory =
  | "AI & LLMs"
  | "Developer Tools"
  | "Design & Creative"
  | "Commerce & Fintech"
  | "Consumer & Media";

export interface CuratedBrand {
  domain: string;
  name: string;
  category: BrandCategory;
  summary: string;
  primaryFont: string;
  colors: string[];
}

export const BRAND_CATEGORIES: BrandCategory[] = [
  "AI & LLMs",
  "Developer Tools",
  "Design & Creative",
  "Commerce & Fintech",
  "Consumer & Media",
];

/**
 * Curated developer, AI, design, and consumer brand kits already extracted on ExtractVibe.
 * Every entry maps directly to /brand/:domain, /api/brand/:domain/export/:format,
 * and /api/brand/:domain/design.md.
 */
export const CURATED_BRANDS: CuratedBrand[] = [
  {
    domain: "stripe.com",
    name: "Stripe",
    category: "Commerce & Fintech",
    summary: "Financial infrastructure palette anchored by indigo accents, slate ink, and crisp geometric type.",
    primaryFont: "sohne-var",
    colors: ["#533afd", "#061b31", "#ffffff", "#64748d"],
  },
  {
    domain: "linear.app",
    name: "Linear",
    category: "Developer Tools",
    summary: "Low-glare dark surfaces paired with a single violet-blue accent and tight Inter typography.",
    primaryFont: "Inter Variable",
    colors: ["#5e6ad2", "#101012", "#f5f5f6", "#8a8f98"],
  },
  {
    domain: "vercel.com",
    name: "Vercel",
    category: "Developer Tools",
    summary: "Strict monochrome contrast using Geist Sans and Geist Mono with cobalt interactive accents.",
    primaryFont: "Geist",
    colors: ["#000000", "#fafafa", "#171717", "#0068d6"],
  },
  {
    domain: "anthropic.com",
    name: "Anthropic",
    category: "AI & LLMs",
    summary: "Warm editorial paper tones, terracotta accent highlights, and calm serif-sans hierarchy.",
    primaryFont: "Styrene B",
    colors: ["#d97757", "#141413", "#faf9f5", "#b0aea5"],
  },
  {
    domain: "openai.com",
    name: "OpenAI",
    category: "AI & LLMs",
    summary: "Neutral grayscale canvas with high-legibility grotesk headings and restrained utility accents.",
    primaryFont: "OpenAI Sans",
    colors: ["#0d0d0d", "#ffffff", "#f4f4f4", "#10a37f"],
  },
  {
    domain: "cursor.com",
    name: "Cursor",
    category: "AI & LLMs",
    summary: "Code-editor contrast with obsidian panels, crisp neutral borders, and sharp monospace accents.",
    primaryFont: "CursorGothic",
    colors: ["#14120b", "#f7f7f4", "#edecec", "#f54e00"],
  },
  {
    domain: "perplexity.ai",
    name: "Perplexity",
    category: "AI & LLMs",
    summary: "Editorial teal accents over soft off-white reading surfaces tuned for citation density.",
    primaryFont: "FK Grotesk",
    colors: ["#20808d", "#191a1a", "#fcfcf9", "#e8e8e3"],
  },
  {
    domain: "elevenlabs.io",
    name: "ElevenLabs",
    category: "AI & LLMs",
    summary: "High-contrast black and white studio typography with restrained neutral grays.",
    primaryFont: "Waldenburg",
    colors: ["#000000", "#ffffff", "#f5f5f5", "#666666"],
  },
  {
    domain: "figma.com",
    name: "Figma",
    category: "Design & Creative",
    summary: "Multi-accent design tool palette spanning red-orange, emerald, and blue over stark neutrals.",
    primaryFont: "Figma Sans",
    colors: ["#0acf83", "#f24e1e", "#1e1e1e", "#ffffff"],
  },
  {
    domain: "framer.com",
    name: "Framer",
    category: "Design & Creative",
    summary: "Deep dark canvas with electric blue calls to action and tight display headlines.",
    primaryFont: "GT Walsheim",
    colors: ["#0055ff", "#050505", "#ffffff", "#888888"],
  },
  {
    domain: "webflow.com",
    name: "Webflow",
    category: "Design & Creative",
    summary: "Bold royal blue primary actions balanced by high-contrast dark surfaces and clean sans copy.",
    primaryFont: "WF Visual Sans",
    colors: ["#146ef5", "#080808", "#ffffff", "#5a5a5a"],
  },
  {
    domain: "github.com",
    name: "GitHub",
    category: "Developer Tools",
    summary: "Primer design tokens built for dense code review, clear status hues, and dual light-dark modes.",
    primaryFont: "Mona Sans",
    colors: ["#24292f", "#1f883d", "#0969da", "#f6f8fa"],
  },
  {
    domain: "supabase.com",
    name: "Supabase",
    category: "Developer Tools",
    summary: "Dark Postgres console surfaces illuminated by signature emerald green status and CTA tokens.",
    primaryFont: "Circular",
    colors: ["#3ecf8e", "#121212", "#ededed", "#2e2e2e"],
  },
  {
    domain: "cloudflare.com",
    name: "Cloudflare",
    category: "Developer Tools",
    summary: "High-visibility signal orange paired with trustworthy navy ink and crisp documentation layouts.",
    primaryFont: "Inter",
    colors: ["#f6821f", "#003682", "#ffffff", "#313131"],
  },
  {
    domain: "resend.com",
    name: "Resend",
    category: "Developer Tools",
    summary: "Near-black developer aesthetic with subtle hairlines, luminous white type, and monospace code blocks.",
    primaryFont: "Inter",
    colors: ["#000000", "#ffffff", "#a1a1aa", "#18181b"],
  },
  {
    domain: "raycast.com",
    name: "Raycast",
    category: "Developer Tools",
    summary: "Command-palette dark UI accented by coral red and subtle translucent surface tiers.",
    primaryFont: "Inter",
    colors: ["#ff6363", "#07080a", "#ffffff", "#9c9ea3"],
  },
  {
    domain: "notion.so",
    name: "Notion",
    category: "Design & Creative",
    summary: "Document-first warm white paper, charcoal ink, and understated cobalt links.",
    primaryFont: "Inter",
    colors: ["#191919", "#ffffff", "#2383e2", "#f7f6f3"],
  },
  {
    domain: "shopify.com",
    name: "Shopify",
    category: "Commerce & Fintech",
    summary: "Merchant-focused dark emerald and bright lime highlights anchored by crisp modern grotesk type.",
    primaryFont: "Shopify Sans",
    colors: ["#95bf47", "#004c3f", "#000000", "#ffffff"],
  },
  {
    domain: "zapier.com",
    name: "Zapier",
    category: "Commerce & Fintech",
    summary: "Warm cream editorial backgrounds with vivid safety orange buttons and high-contrast black type.",
    primaryFont: "Degular",
    colors: ["#ff4f00", "#201515", "#fff3e6", "#ffffff"],
  },
  {
    domain: "discord.com",
    name: "Discord",
    category: "Consumer & Media",
    summary: "Signature blurple primary actions paired with charcoal dark surfaces and expressive display fonts.",
    primaryFont: "gg sans",
    colors: ["#5865f2", "#23272a", "#ffffff", "#2c2f33"],
  },
  {
    domain: "slack.com",
    name: "Slack",
    category: "Consumer & Media",
    summary: "Deep aubergine header surfaces contrasted with clean white workspaces and four-color status accents.",
    primaryFont: "Larsseit",
    colors: ["#4a154b", "#36c5f0", "#2eb67d", "#ffffff"],
  },
  {
    domain: "airbnb.com",
    name: "Airbnb",
    category: "Consumer & Media",
    summary: "Coral rausch accents over pure white photography cards with soft gray hairlines.",
    primaryFont: "Airbnb Cereal",
    colors: ["#ff385c", "#222222", "#ffffff", "#717171"],
  },
  {
    domain: "spotify.com",
    name: "Spotify",
    category: "Consumer & Media",
    summary: "Pure black audio stage with vivid green playback controls and bold geometric display titles.",
    primaryFont: "Spotify Mix",
    colors: ["#1db954", "#121212", "#ffffff", "#b3b3b3"],
  },
  {
    domain: "apple.com",
    name: "Apple",
    category: "Consumer & Media",
    summary: "Ultra-clean neutral canvas with SF Pro typography, hairline dividers, and cobalt action links.",
    primaryFont: "SF Pro Display",
    colors: ["#0071e3", "#1d1d1f", "#fbfbfd", "#86868b"],
  },
];

export function getRelatedBrands(currentDomain: string, count = 4): CuratedBrand[] {
  const normalized = currentDomain.toLowerCase().replace(/^www\./, "");
  const current = CURATED_BRANDS.find((b) => b.domain === normalized);
  const others = CURATED_BRANDS.filter((b) => b.domain !== normalized);

  if (!current) {
    return others.slice(0, count);
  }

  const sameCategory = others.filter((b) => b.category === current.category);
  const differentCategory = others.filter((b) => b.category !== current.category);
  return [...sameCategory, ...differentCategory].slice(0, count);
}
