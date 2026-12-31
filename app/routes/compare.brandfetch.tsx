import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowUpRight, Check, Minus } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { MarketingLayout } from "~/components/marketing-layout";
import { trackSiteEvent } from "~/lib/analytics";

export function meta() {
  return [
    {
      title:
        "ExtractVibe vs Brandfetch (2026): Pricing, Design Tokens & Open-Source Comparison",
    },
    {
      name: "description",
      content:
        "Compare ExtractVibe and Brandfetch in 2026. 500 free monthly extractions vs 100 one-time free fetches, Tailwind v4 and W3C tokens, DESIGN.md for AI coding agents, and MIT self-hosting.",
    },
    {
      property: "og:title",
      content: "ExtractVibe vs Brandfetch (2026 Comparison)",
    },
    {
      property: "og:description",
      content:
        "Side-by-side comparison of Brand API quotas, $99/mo pricing cliffs, Tailwind/CSS/DESIGN.md exports, and self-hosting.",
    },
  ];
}

interface ComparisonRow {
  feature: string;
  extractvibe: string;
  brandfetch: string;
  evWins?: boolean;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  {
    feature: "Free Brand API quota",
    extractvibe: "500 extractions every month (renews monthly)",
    brandfetch: "100 Brand API fetches total (one-time lifetime cap)",
    evWins: true,
  },
  {
    feature: "First paid tier",
    extractvibe: "$19/mo Starter (5,000/mo, launching soon)",
    brandfetch: "$99/mo Growth (2,500 Brand API fetches/mo)",
    evWins: true,
  },
  {
    feature: "Overage cost",
    extractvibe: "Self-host on Cloudflare Workers for $0 license fee",
    brandfetch: "~$0.10 per additional Brand API fetch",
    evWins: true,
  },
  {
    feature: "License & self-hosting",
    extractvibe: "MIT open source (full repo on GitHub)",
    brandfetch: "Proprietary closed-source SaaS",
    evWins: true,
  },
  {
    feature: "Tailwind v4 & CSS Variables export",
    extractvibe: "Built-in (@theme blocks, :root vars, W3C tokens)",
    brandfetch: "JSON only (manual token conversion required)",
    evWins: true,
  },
  {
    feature: "Google-spec DESIGN.md for AI agents",
    extractvibe: "Auto-generated at /api/brand/:domain/design.md",
    brandfetch: "Not available",
    evWins: true,
  },
  {
    feature: "Brand voice, tone & do/don't rules",
    extractvibe: "5-axis tone spectrum, copy patterns, inferred rules",
    brandfetch: "Visual assets and company firmographics only",
    evWins: true,
  },
  {
    feature: "Buttons, shadows & gradients",
    extractvibe: "Extracted from live headless browser render",
    brandfetch: "Colors, fonts, and logos only",
    evWins: true,
  },
  {
    feature: "High-volume Logo CDN",
    extractvibe: "Extracted assets via R2 + LoadLogo enrichment",
    brandfetch: "1M free Logo API renders/mo (attribution required)",
    evWins: false,
  },
  {
    feature: "Agent self-provisioning",
    extractvibe: "POST /api/agent/bootstrap (instant key + 25 credits)",
    brandfetch: "Human account signup required",
    evWins: true,
  },
];

const QUICK_SAMPLES = ["stripe.com", "linear.app", "vercel.com", "anthropic.com"];

function normalizeDomain(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    return new URL(withProtocol).hostname.replace(/^www\./, "");
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0];
  }
}

export default function CompareBrandfetchPage() {
  const navigate = useNavigate();
  const [domainInput, setDomainInput] = useState("");

  function handleTryDomain(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizeDomain(domainInput);
    if (!clean || !clean.includes(".")) return;
    trackSiteEvent("compare_try_domain", clean);
    navigate(`/brand/${encodeURIComponent(clean)}`);
  }

  return (
    <MarketingLayout>
      {/* Hero */}
      <section className="px-6 py-20 md:py-28">
        <div className="mx-auto max-w-5xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[hsl(var(--muted-foreground))]">
            Comparison · Updated December 2026
          </p>
          <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.08] tracking-tight sm:text-5xl md:text-6xl">
            <span className="font-bold">ExtractVibe vs Brandfetch:</span>{" "}
            <span className="font-normal text-[hsl(var(--muted-foreground))]">
              skip the 100-fetch cliff.
            </span>
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-relaxed text-[hsl(var(--muted-foreground))] sm:text-lg">
            Brandfetch gives you 100 Brand API fetches total on its free tier, then jumps to
            $99/month. ExtractVibe gives you 500 full extractions every month for free, exports
            Tailwind v4, CSS variables, W3C tokens, and DESIGN.md files, and ships under the MIT
            license.
          </p>

          {/* Key numbers strip */}
          <div className="mt-10 grid grid-cols-1 gap-6 border-t border-b border-[hsl(var(--border))] py-6 sm:grid-cols-3">
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                Free monthly Brand API
              </p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">500 / mo</p>
              <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                vs 100 lifetime fetches on Brandfetch Free
              </p>
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                Developer exports
              </p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">6 formats</p>
              <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                JSON, Tailwind v4, CSS vars, W3C tokens, Markdown, DESIGN.md
              </p>
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                Self-hosting cost
              </p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums">$0 MIT</p>
              <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                Deploy on your own Cloudflare Workers account
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 cursor-pointer px-6">
              <Link
                to="/sign-up"
                onClick={() => trackSiteEvent("compare_cta_signup_hero")}
              >
                Start free (500/mo)
                <ArrowUpRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-12 cursor-pointer px-6">
              <Link
                to="/brands"
                onClick={() => trackSiteEvent("compare_cta_directory")}
              >
                Browse live brand kits
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Try a live extraction right here */}
      <section className="border-t border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30">
        <div className="mx-auto max-w-5xl px-6 py-12">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold">
                Test output quality with zero signup
              </h2>
              <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">
                Open a full brand kit with Tailwind v4, CSS variables, and DESIGN.md export.
              </p>
            </div>
            <form
              onSubmit={handleTryDomain}
              className="flex w-full max-w-md flex-col gap-2 sm:flex-row"
            >
              <label htmlFor="compare-domain" className="sr-only">
                Domain to inspect
              </label>
              <Input
                id="compare-domain"
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="Enter a domain (e.g. stripe.com)"
                className="h-11 flex-1 rounded-full bg-[hsl(var(--background))] px-4 text-base sm:text-sm"
              />
              <Button type="submit" variant="default" className="h-11 cursor-pointer px-5">
                Inspect
                <ArrowUpRight className="ml-1 h-4 w-4" />
              </Button>
            </form>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
            <span>Cached samples:</span>
            {QUICK_SAMPLES.map((domain) => (
              <Link
                key={domain}
                to={`/brand/${domain}`}
                onClick={() => trackSiteEvent("compare_sample_click", domain)}
                className="inline-flex min-h-[44px] items-center rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3.5 font-mono text-xs text-[hsl(var(--foreground))] transition-colors hover:border-[hsl(var(--foreground))]/40"
              >
                {domain}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Side-by-Side Comparison */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-5xl px-6 py-16 md:py-24">
          <h2 className="font-display text-3xl font-bold tracking-tight">
            Feature and pricing breakdown
          </h2>
          <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">
            Based on published Brandfetch plans and ExtractVibe production limits as of December
            2026.
          </p>

          {/* Desktop table */}
          <div className="mt-10 hidden md:block">
            <div className="grid grid-cols-[1.1fr_1.4fr_1.4fr] border-b border-[hsl(var(--foreground))]/20 pb-3 text-xs font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
              <div>Capability</div>
              <div className="text-[hsl(var(--foreground))]">ExtractVibe</div>
              <div>Brandfetch</div>
            </div>
            <div className="divide-y divide-[hsl(var(--border))]">
              {COMPARISON_ROWS.map((row) => (
                <div
                  key={row.feature}
                  className="grid grid-cols-[1.1fr_1.4fr_1.4fr] items-start gap-6 py-4 text-sm"
                >
                  <div className="font-medium text-[hsl(var(--foreground))]">
                    {row.feature}
                  </div>
                  <div className="flex items-start gap-2 text-[hsl(var(--foreground))]">
                    {row.evWins ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--success))]" />
                    ) : (
                      <Minus className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" />
                    )}
                    <span>{row.extractvibe}</span>
                  </div>
                  <div className="text-[hsl(var(--muted-foreground))]">{row.brandfetch}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Mobile stacked rows (no horizontal scroll) */}
          <div className="mt-8 divide-y divide-[hsl(var(--border))] md:hidden">
            {COMPARISON_ROWS.map((row) => (
              <div key={row.feature} className="py-5">
                <h3 className="text-sm font-semibold text-[hsl(var(--foreground))]">
                  {row.feature}
                </h3>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 font-mono text-xs uppercase text-[hsl(var(--foreground))]">
                      ExtractVibe
                    </span>
                    <span className="text-right text-[hsl(var(--foreground))]">
                      {row.extractvibe}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="shrink-0 font-mono text-xs uppercase text-[hsl(var(--muted-foreground))]">
                      Brandfetch
                    </span>
                    <span className="text-right text-[hsl(var(--muted-foreground))]">
                      {row.brandfetch}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Honest decision guide */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-5xl px-6 py-16 md:py-24">
          <h2 className="font-display text-3xl font-bold tracking-tight">
            Which tool fits your workload?
          </h2>

          <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-2">
            <div className="border-t border-[hsl(var(--foreground))] pt-6">
              <h3 className="text-lg font-semibold">Choose ExtractVibe when</h3>
              <ul className="mt-4 space-y-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--foreground))]" />
                  <span>
                    You build AI coding workflows, design systems, or auto-themed apps and need
                    Tailwind v4, CSS variables, W3C tokens, or DESIGN.md directly from any URL.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--foreground))]" />
                  <span>
                    You need recurring monthly free extractions (500/mo) rather than a 100-request
                    lifetime sandbox followed by a $99/mo minimum.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--foreground))]" />
                  <span>
                    You want brand voice analysis, copywriting patterns, button specs, and the
                    option to self-host the MIT codebase on your own Cloudflare account.
                  </span>
                </li>
              </ul>
            </div>

            <div className="border-t border-[hsl(var(--border))] pt-6">
              <h3 className="text-lg font-semibold">Choose Brandfetch when</h3>
              <ul className="mt-4 space-y-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                <li className="flex items-start gap-2.5">
                  <Minus className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" />
                  <span>
                    Your primary requirement is a dedicated Logo CDN serving millions of hotlinked
                    company logos per month (their Logo API includes 1M free renders/mo).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Minus className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" />
                  <span>
                    You need merchant transaction enrichment feeds or enterprise SLA contracts
                    for banking and fintech card statements.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-16 md:flex-row md:items-end md:justify-between md:py-24">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Try 500 extractions a month for free.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
              No credit card required. Or clone github.com/seangeng/extractvibe and deploy on your
              own Cloudflare Workers account.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 cursor-pointer px-6">
              <Link
                to="/sign-up"
                onClick={() => trackSiteEvent("compare_cta_signup_footer")}
              >
                Create free account
                <ArrowUpRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-12 cursor-pointer px-6">
              <Link
                to="/docs"
                onClick={() => trackSiteEvent("compare_cta_docs")}
              >
                Read API docs
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
}
