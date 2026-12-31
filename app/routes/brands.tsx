import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowUpRight, Search, FileCode2, FileText } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { MarketingLayout } from "~/components/marketing-layout";
import {
  BRAND_CATEGORIES,
  CURATED_BRANDS,
  type BrandCategory,
} from "~/lib/curated-brands";
import { trackSiteEvent } from "~/lib/analytics";
import { cn } from "~/lib/utils";

export function meta() {
  return [
    {
      title:
        "Brand Kit & Design System Directory: 24 Developer & AI Brands | ExtractVibe",
    },
    {
      name: "description",
      content:
        "Inspect live color palettes, typography scales, brand voice, Tailwind v4 themes, CSS variables, W3C tokens, and DESIGN.md specs for Stripe, Linear, Vercel, Anthropic, OpenAI, and more.",
    },
    {
      property: "og:title",
      content: "Brand Kit & Design System Directory | ExtractVibe",
    },
    {
      property: "og:description",
      content:
        "Browse extracted brand kits and export Tailwind v4, CSS variables, W3C tokens, and DESIGN.md files with zero signup.",
    },
  ];
}

function normalizeDomainInput(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0];
  }
}

export default function BrandsDirectoryPage() {
  const navigate = useNavigate();
  const [selectedCategory, setSelectedCategory] = useState<"All" | BrandCategory>("All");
  const [query, setQuery] = useState("");
  const [customDomain, setCustomDomain] = useState("");

  const filteredBrands = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CURATED_BRANDS.filter((brand) => {
      const categoryMatch =
        selectedCategory === "All" || brand.category === selectedCategory;
      if (!categoryMatch) return false;
      if (!q) return true;
      return (
        brand.name.toLowerCase().includes(q) ||
        brand.domain.toLowerCase().includes(q) ||
        brand.primaryFont.toLowerCase().includes(q) ||
        brand.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, query]);

  function handleCustomExtract(e: React.FormEvent) {
    e.preventDefault();
    const domain = normalizeDomainInput(customDomain);
    if (!domain || !domain.includes(".")) return;
    trackSiteEvent("directory_extract", domain);
    navigate(`/brand/${encodeURIComponent(domain)}`);
  }

  return (
    <MarketingLayout>
      {/* Hero */}
      <section className="px-6 py-20 md:py-28">
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[hsl(var(--muted-foreground))]">
            Brand directory
          </p>
          <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <h1 className="font-display text-4xl leading-[1.08] tracking-tight sm:text-5xl">
                <span className="font-bold">Design systems,</span>{" "}
                <span className="font-normal text-[hsl(var(--muted-foreground))]">
                  ready to export.
                </span>
              </h1>
              <p className="mt-4 text-base leading-relaxed text-[hsl(var(--muted-foreground))]">
                Browse {CURATED_BRANDS.length} extracted brand kits across AI, developer tools,
                design platforms, and commerce. Open any brand for hex palettes, font stacks,
                voice analysis, Tailwind v4 themes, CSS variables, and DESIGN.md files.
              </p>
            </div>

            {/* Extract any unlisted domain */}
            <form
              onSubmit={handleCustomExtract}
              className="flex w-full max-w-md flex-col gap-2 sm:flex-row"
            >
              <label htmlFor="directory-domain" className="sr-only">
                Extract any website domain
              </label>
              <Input
                id="directory-domain"
                type="text"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="Extract any domain (e.g. posthog.com)"
                className="h-11 flex-1 rounded-full px-4 text-base sm:text-sm"
              />
              <Button
                type="submit"
                variant="default"
                className="h-11 shrink-0 cursor-pointer px-5"
              >
                Extract
                <ArrowUpRight className="ml-1 h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-6xl px-6 py-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div
              className="flex flex-wrap gap-2"
              role="tablist"
              aria-label="Filter brands by category"
            >
              {(["All", ...BRAND_CATEGORIES] as const).map((category) => {
                const active = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedCategory(category);
                      trackSiteEvent("directory_filter", category);
                    }}
                    className={cn(
                      "min-h-[44px] cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                      active
                        ? "border-[hsl(var(--foreground))] bg-[hsl(var(--foreground))] text-[hsl(var(--background))]"
                        : "border-[hsl(var(--border))] bg-transparent text-[hsl(var(--muted-foreground))] hover:border-[hsl(var(--foreground))]/40 hover:text-[hsl(var(--foreground))]"
                    )}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full md:w-64">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
              <label htmlFor="brand-search" className="sr-only">
                Filter directory
              </label>
              <Input
                id="brand-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by brand or font"
                className="h-11 rounded-full pl-10 pr-4 text-base md:text-sm"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Brand Grid */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-6xl px-6 py-12 md:py-16">
          <div className="mb-6 flex items-center justify-between text-xs text-[hsl(var(--muted-foreground))]">
            <span>
              Showing {filteredBrands.length} of {CURATED_BRANDS.length} curated brand kits
            </span>
            <span>All exports free via public API</span>
          </div>

          {filteredBrands.length === 0 ? (
            <div className="border-t border-b border-[hsl(var(--border))] py-16 text-center">
              <p className="text-base font-medium text-[hsl(var(--foreground))]">
                No curated brand matched "{query}".
              </p>
              <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">
                Paste any live domain above to extract its palette, fonts, and DESIGN.md now.
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-6 h-11 cursor-pointer"
                onClick={() => {
                  setQuery("");
                  setSelectedCategory("All");
                }}
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredBrands.map((brand) => (
                <article
                  key={brand.domain}
                  className="flex flex-col justify-between rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 transition-colors hover:border-[hsl(var(--foreground))]/35"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        to={`/brand/${brand.domain}`}
                        onClick={() => trackSiteEvent("directory_open_brand", brand.domain)}
                        className="group flex min-h-[44px] items-center gap-3"
                      >
                        <img
                          src={`https://img.loadlogo.com/${brand.domain}`}
                          alt={`${brand.name} logo`}
                          className="h-8 w-8 shrink-0 rounded-md object-contain"
                          loading="lazy"
                        />
                        <div className="min-w-0">
                          <h2 className="truncate text-base font-semibold text-[hsl(var(--foreground))] group-hover:underline">
                            {brand.name}
                          </h2>
                          <p className="truncate font-mono text-xs text-[hsl(var(--muted-foreground))]">
                            {brand.domain}
                          </p>
                        </div>
                      </Link>
                      <span className="shrink-0 font-mono text-[11px] text-[hsl(var(--muted-foreground))]">
                        {brand.primaryFont}
                      </span>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                      {brand.summary}
                    </p>

                    {/* Color strip */}
                    <div className="mt-4 flex h-8 overflow-hidden rounded-lg border border-[hsl(var(--border))]">
                      {brand.colors.map((hex) => (
                        <div
                          key={`${brand.domain}-${hex}`}
                          className="flex-1"
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Quick actions */}
                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-[hsl(var(--border))] pt-3 text-xs">
                    <Link
                      to={`/brand/${brand.domain}`}
                      onClick={() => trackSiteEvent("directory_open_brand", brand.domain)}
                      className="inline-flex min-h-[44px] items-center gap-1 font-medium text-[hsl(var(--foreground))] underline-offset-4 hover:underline"
                    >
                      View kit
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>

                    <div className="flex items-center gap-3">
                      <a
                        href={`/api/brand/${brand.domain}/export/tailwind`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackSiteEvent("directory_export_tailwind", brand.domain)}
                        className="inline-flex min-h-[44px] items-center gap-1 font-mono text-[hsl(var(--muted-foreground))] underline-offset-4 hover:text-[hsl(var(--foreground))] hover:underline"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        Tailwind
                      </a>
                      <a
                        href={`/api/brand/${brand.domain}/design.md`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackSiteEvent("directory_export_design_md", brand.domain)}
                        className="inline-flex min-h-[44px] items-center gap-1 font-mono text-[hsl(var(--muted-foreground))] underline-offset-4 hover:text-[hsl(var(--foreground))] hover:underline"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        DESIGN.md
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-16 md:flex-row md:items-end md:justify-between md:py-24">
          <div className="max-w-xl">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-[hsl(var(--muted-foreground))]">
              API and MCP access
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Pull any brand kit straight into your editor.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
              Free accounts include 500 extractions per month, full REST API access, Tailwind v4
              and W3C Design Token exports, and Google-spec DESIGN.md generation.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 cursor-pointer px-6">
              <Link
                to="/sign-up"
                onClick={() => trackSiteEvent("directory_cta_signup")}
              >
                Get 500 free credits/mo
                <ArrowUpRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-12 cursor-pointer px-6">
              <Link
                to="/compare/brandfetch"
                onClick={() => trackSiteEvent("directory_cta_compare")}
              >
                Compare vs Brandfetch
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
}
