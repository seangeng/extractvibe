import { Link, useNavigate } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  FileCode2,
  FileText,
  Search,
} from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { MarketingLayout } from "~/components/marketing-layout";
import { CURATED_BRANDS } from "~/lib/curated-brands";
import { trackSiteEvent } from "~/lib/analytics";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/brands";
import type { Env } from "../../server/env";
import {
  ALL_DIRECTORY_CATEGORIES,
  DEFAULT_DIRECTORY_PAGE_SIZE,
  DIRECTORY_LETTERS,
  buildDirectoryCollectionJsonLd,
  listDirectoryBrands,
  paginateDirectoryBrands,
  type DirectoryCategory,
} from "../../server/lib/brand-directory";

type CloudflareLoaderContext = {
  env: Env;
  ctx: ExecutionContext;
};

export async function loader({ request, context }: Route.LoaderArgs) {
  const cloudflare = context.cloudflare as CloudflareLoaderContext;
  const url = new URL(request.url);

  const rawCategory = url.searchParams.get("category")?.trim() || null;
  const activeCategory: DirectoryCategory | null =
    rawCategory &&
    ALL_DIRECTORY_CATEGORIES.includes(rawCategory as DirectoryCategory)
      ? (rawCategory as DirectoryCategory)
      : null;

  const rawLetter = url.searchParams.get("letter")?.trim().toUpperCase() || null;
  const activeLetter =
    rawLetter && (DIRECTORY_LETTERS as readonly string[]).includes(rawLetter)
      ? rawLetter
      : null;

  const query = url.searchParams.get("q")?.trim() || "";
  const rawPage = Number(url.searchParams.get("page") || "1");
  const requestedPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const allBrands = await listDirectoryBrands(cloudflare.env);
  const directory = paginateDirectoryBrands(allBrands, {
    category: activeCategory,
    letter: activeLetter,
    query,
    page: requestedPage,
    pageSize: DEFAULT_DIRECTORY_PAGE_SIZE,
  });

  const featuredBrands = activeCategory
    ? CURATED_BRANDS.filter((b) => b.category === activeCategory)
    : CURATED_BRANDS;

  return {
    featuredBrands,
    directory,
    filters: {
      category: activeCategory,
      letter: activeLetter,
      query,
    },
  };
}

function buildBrandsHref(params: {
  category?: string | null;
  letter?: string | null;
  q?: string | null;
  page?: number | null;
}): string {
  const search = new URLSearchParams();
  if (params.category) search.set("category", params.category);
  if (params.letter) search.set("letter", params.letter);
  if (params.q) search.set("q", params.q);
  if (params.page && params.page > 1) search.set("page", String(params.page));
  const qs = search.toString();
  return qs ? `/brands?${qs}` : "/brands";
}

export function meta({ data }: Route.MetaArgs) {
  const total = data?.directory.totalAll ?? CURATED_BRANDS.length;
  const page = data?.directory.page ?? 1;
  const totalPages = data?.directory.totalPages ?? 1;
  const category = data?.filters.category ?? null;
  const letter = data?.filters.letter ?? null;
  const query = data?.filters.query ?? "";

  let title = `Brand Kit & Design System Directory: ${total} Live Brands | ExtractVibe`;
  if (category) {
    title = `${category} Brand Kits & Design Systems | ExtractVibe`;
  } else if (letter) {
    title = `Brands Starting With ${letter} | ExtractVibe Directory`;
  } else if (page > 1) {
    title = `Brand Kit & Design System Directory (Page ${page} of ${totalPages}) | ExtractVibe`;
  }

  const description = `Inspect live color palettes, typography scales, brand voice, Tailwind v4 themes, CSS variables, W3C tokens, and DESIGN.md specs across ${total} extracted brand kits.`;

  const canonicalHref = `https://extractvibe.com${buildBrandsHref({
    category,
    letter,
    q: query || null,
    page,
  })}`;

  const tags: Array<Record<string, string>> = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { tagName: "link", rel: "canonical", href: canonicalHref },
  ];

  if (page > 1) {
    tags.push({
      tagName: "link",
      rel: "prev",
      href: `https://extractvibe.com${buildBrandsHref({
        category,
        letter,
        q: query || null,
        page: page - 1,
      })}`,
    });
  }

  if (page < totalPages) {
    tags.push({
      tagName: "link",
      rel: "next",
      href: `https://extractvibe.com${buildBrandsHref({
        category,
        letter,
        q: query || null,
        page: page + 1,
      })}`,
    });
  }

  return tags;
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

export default function BrandsDirectoryPage({
  loaderData,
}: Route.ComponentProps) {
  const { featuredBrands, directory, filters } = loaderData;
  const navigate = useNavigate();
  const [customDomain, setCustomDomain] = useState("");
  const [searchInput, setSearchInput] = useState(filters.query);

  const showFeaturedSection =
    directory.page === 1 &&
    !filters.letter &&
    !filters.query &&
    featuredBrands.length > 0;

  const pageNumbers = Array.from(
    { length: directory.totalPages },
    (_, i) => i + 1
  );

  const rangeStart =
    directory.totalFiltered === 0
      ? 0
      : (directory.page - 1) * directory.pageSize + 1;
  const rangeEnd = Math.min(
    directory.page * directory.pageSize,
    directory.totalFiltered
  );

  const collectionJsonLd = buildDirectoryCollectionJsonLd(
    directory.items,
    directory.page,
    directory.pageSize,
    directory.totalAll
  );

  function handleCustomExtract(e: React.FormEvent) {
    e.preventDefault();
    const domain = normalizeDomainInput(customDomain);
    if (!domain || !domain.includes(".")) return;
    trackSiteEvent("directory_extract", domain);
    navigate(`/brand/${encodeURIComponent(domain)}`);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nextHref = buildBrandsHref({
      category: filters.category,
      letter: filters.letter,
      q: searchInput.trim() || null,
      page: 1,
    });
    trackSiteEvent("directory_search", searchInput.trim() || "clear");
    navigate(nextHref);
  }

  return (
    <MarketingLayout>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }}
      />

      {/* Hero */}
      <section className="px-6 py-16 md:py-24">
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
                Browse {directory.totalAll.toLocaleString()} extracted brand kits across AI,
                developer tools, design platforms, commerce, and the wider web. Open any brand for
                hex palettes, font stacks, voice analysis, Tailwind v4 themes, CSS variables, and
                DESIGN.md files.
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

      {/* Crawl-friendly Category Filter & Search Bar */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-6xl px-6 py-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <nav
              aria-label="Filter brands by category"
              className="flex flex-wrap gap-1.5"
            >
              <Link
                to={buildBrandsHref({
                  category: null,
                  letter: filters.letter,
                  q: filters.query || null,
                  page: 1,
                })}
                aria-current={!filters.category ? "page" : undefined}
                onClick={() => trackSiteEvent("directory_filter", "All")}
                className={cn(
                  "inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors sm:min-h-[38px] lg:px-3 lg:text-xs",
                  !filters.category
                    ? "border-[hsl(var(--foreground))] bg-[hsl(var(--foreground))] text-[hsl(var(--background))]"
                    : "border-[hsl(var(--border))] bg-transparent text-[hsl(var(--muted-foreground))] hover:border-[hsl(var(--foreground))]/40 hover:text-[hsl(var(--foreground))]"
                )}
              >
                All
                <span className="font-mono text-[11px] tabular-nums opacity-75">
                  {directory.totalAll}
                </span>
              </Link>

              {ALL_DIRECTORY_CATEGORIES.map((category) => {
                const count = directory.categoryCounts[category] ?? 0;
                if (count === 0 && filters.category !== category) return null;
                const active = filters.category === category;
                return (
                  <Link
                    key={category}
                    to={buildBrandsHref({
                      category,
                      letter: filters.letter,
                      q: filters.query || null,
                      page: 1,
                    })}
                    aria-current={active ? "page" : undefined}
                    onClick={() => trackSiteEvent("directory_filter", category)}
                    className={cn(
                      "inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors sm:min-h-[38px] lg:px-3 lg:text-xs",
                      active
                        ? "border-[hsl(var(--foreground))] bg-[hsl(var(--foreground))] text-[hsl(var(--background))]"
                        : "border-[hsl(var(--border))] bg-transparent text-[hsl(var(--muted-foreground))] hover:border-[hsl(var(--foreground))]/40 hover:text-[hsl(var(--foreground))]"
                    )}
                  >
                    {category}
                    <span className="font-mono text-[11px] tabular-nums opacity-75">
                      {count}
                    </span>
                  </Link>
                );
              })}
            </nav>

            <form
              method="get"
              action="/brands"
              onSubmit={handleSearchSubmit}
              className="relative w-full shrink-0 lg:w-60"
            >
              {filters.category && (
                <input type="hidden" name="category" value={filters.category} />
              )}
              {filters.letter && (
                <input type="hidden" name="letter" value={filters.letter} />
              )}
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
              <label htmlFor="brand-search" className="sr-only">
                Filter directory by domain, brand name, or font
              </label>
              <Input
                id="brand-search"
                name="q"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search domain or brand"
                className="h-11 rounded-full pl-10 pr-4 text-base md:text-sm"
              />
            </form>
          </div>
        </div>
      </section>

      {/* Featured 24 Brand Kits */}
      {showFeaturedSection && (
        <section className="border-t border-[hsl(var(--border))]">
          <div className="mx-auto max-w-6xl px-6 py-12 md:py-16">
            <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.2em] text-[hsl(var(--muted-foreground))]">
                  Featured brand kits
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">
                  {filters.category
                    ? `Featured in ${filters.category}`
                    : `Featured ${CURATED_BRANDS.length} design systems`}
                </h2>
              </div>
              <a
                href="#all-extracted-brands"
                className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-[hsl(var(--foreground))] underline-offset-4 hover:underline"
              >
                Jump to all {directory.totalAll} brands
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featuredBrands.map((brand) => (
                <article
                  key={brand.domain}
                  className="flex flex-col justify-between rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 transition-colors hover:border-[hsl(var(--foreground))]/35"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        to={`/brand/${brand.domain}`}
                        onClick={() =>
                          trackSiteEvent("directory_open_brand", brand.domain)
                        }
                        className="group flex min-h-[44px] items-center gap-3"
                      >
                        <img
                          src={`https://img.loadlogo.com/${brand.domain}`}
                          alt={`${brand.name} logo`}
                          className="h-8 w-8 shrink-0 rounded-md object-contain"
                          loading="lazy"
                        />
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-semibold text-[hsl(var(--foreground))] group-hover:underline">
                            {brand.name}
                          </h3>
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
                      onClick={() =>
                        trackSiteEvent("directory_open_brand", brand.domain)
                      }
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
                        onClick={() =>
                          trackSiteEvent(
                            "directory_export_tailwind",
                            brand.domain
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-1 font-mono text-[hsl(var(--muted-foreground))] underline-offset-4 hover:text-[hsl(var(--foreground))] hover:underline"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        Tailwind
                      </a>
                      <a
                        href={`/api/brand/${brand.domain}/design.md`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          trackSiteEvent(
                            "directory_export_design_md",
                            brand.domain
                          )
                        }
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
          </div>
        </section>
      )}

      {/* Full Crawlable A-Z Indexed Brand Directory */}
      <section
        id="all-extracted-brands"
        className="border-t border-[hsl(var(--border))]"
      >
        <div className="mx-auto max-w-6xl px-6 py-12 md:py-16">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-[hsl(var(--muted-foreground))]">
                A-Z index
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">
                {filters.letter
                  ? `Extracted brands starting with ${filters.letter}`
                  : filters.category
                  ? `All ${filters.category} brands`
                  : "All extracted brand kits"}
              </h2>
            </div>
            <p className="text-xs tabular-nums text-[hsl(var(--muted-foreground))]">
              Showing {rangeStart}-{rangeEnd} of{" "}
              {directory.totalFiltered.toLocaleString()} indexed domains
              {directory.totalPages > 1
                ? ` (page ${directory.page} of ${directory.totalPages})`
                : ""}
            </p>
          </div>

          {/* A-Z Crawlable Letter Index Bar */}
          <nav
            aria-label="Browse brands alphabetically"
            className="mt-6 flex flex-wrap items-center gap-1 border-b border-[hsl(var(--border))] pb-4"
          >
            <Link
              to={buildBrandsHref({
                category: filters.category,
                letter: null,
                q: filters.query || null,
                page: 1,
              })}
              aria-current={!filters.letter ? "page" : undefined}
              className={cn(
                "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md px-2.5 text-xs font-medium transition-colors sm:min-h-[34px] sm:min-w-[36px]",
                !filters.letter
                  ? "bg-[hsl(var(--foreground))] text-[hsl(var(--background))]"
                  : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:underline"
              )}
            >
              All
            </Link>
            {DIRECTORY_LETTERS.map((letter) => {
              const count = directory.letterCounts[letter] ?? 0;
              const active = filters.letter === letter;
              if (count === 0 && !active) {
                return (
                  <span
                    key={letter}
                    aria-disabled="true"
                    className="inline-flex min-h-[44px] min-w-[36px] items-center justify-center font-mono text-xs text-[hsl(var(--muted-foreground))]/35 sm:min-h-[34px] sm:min-w-[30px]"
                  >
                    {letter}
                  </span>
                );
              }
              return (
                <Link
                  key={letter}
                  to={buildBrandsHref({
                    category: filters.category,
                    letter,
                    q: filters.query || null,
                    page: 1,
                  })}
                  aria-current={active ? "page" : undefined}
                  onClick={() => trackSiteEvent("directory_letter", letter)}
                  title={`${count} brands starting with ${letter}`}
                  className={cn(
                    "inline-flex min-h-[44px] min-w-[36px] items-center justify-center rounded-md font-mono text-xs font-medium transition-colors sm:min-h-[34px] sm:min-w-[30px]",
                    active
                      ? "bg-[hsl(var(--foreground))] text-[hsl(var(--background))]"
                      : "text-[hsl(var(--foreground))] hover:underline"
                  )}
                >
                  {letter}
                </Link>
              );
            })}
          </nav>

          {/* Directory Rows (clean hairline layout, zero nested cards) */}
          {directory.items.length === 0 ? (
            <div className="border-b border-[hsl(var(--border))] py-14 text-center">
              <p className="text-base font-medium text-[hsl(var(--foreground))]">
                No indexed brand matched your current filters.
              </p>
              <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">
                Enter any domain in the extract bar above to generate its color
                palette, typography scale, and DESIGN.md immediately.
              </p>
              <div className="mt-6">
                <Button asChild variant="outline" className="h-11">
                  <Link
                    to="/brands"
                    onClick={() => setSearchInput("")}
                  >
                    Reset filters
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8">
              {directory.items.map((brand) => (
                <div
                  key={brand.domain}
                  className="flex items-center justify-between gap-3 border-b border-[hsl(var(--border))] py-2.5"
                >
                  <Link
                    to={`/brand/${brand.domain}`}
                    onClick={() =>
                      trackSiteEvent("directory_index_open", brand.domain)
                    }
                    className="group flex min-h-[44px] min-w-0 flex-1 items-center gap-3"
                  >
                    <img
                      src={`https://img.loadlogo.com/${brand.domain}`}
                      alt=""
                      className="h-6 w-6 shrink-0 rounded object-contain"
                      loading="lazy"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[hsl(var(--foreground))] underline-offset-4 group-hover:underline">
                        {brand.name}
                      </p>
                      <p className="truncate font-mono text-xs text-[hsl(var(--muted-foreground))]">
                        {brand.domain}
                      </p>
                    </div>
                  </Link>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="hidden xl:inline text-[11px] text-[hsl(var(--muted-foreground))]">
                      {brand.category}
                    </span>
                    <a
                      href={`/api/brand/${brand.domain}/design.md`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Download DESIGN.md for ${brand.domain}`}
                      onClick={() =>
                        trackSiteEvent(
                          "directory_index_design_md",
                          brand.domain
                        )
                      }
                      className="inline-flex min-h-[44px] items-center px-1.5 font-mono text-[11px] text-[hsl(var(--muted-foreground))] underline-offset-4 hover:text-[hsl(var(--foreground))] hover:underline"
                    >
                      MD
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Crawlable Numbered Pagination */}
          {directory.totalPages > 1 && (
            <nav
              aria-label="Brand directory pagination"
              className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[hsl(var(--border))] pt-6"
            >
              <div>
                {directory.page > 1 ? (
                  <Link
                    to={buildBrandsHref({
                      category: filters.category,
                      letter: filters.letter,
                      q: filters.query || null,
                      page: directory.page - 1,
                    })}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[hsl(var(--border))] px-4 text-sm font-medium text-[hsl(var(--foreground))] transition-colors hover:border-[hsl(var(--foreground))]/40"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Previous
                  </Link>
                ) : (
                  <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[hsl(var(--border))]/50 px-4 text-sm text-[hsl(var(--muted-foreground))]/50">
                    <ArrowLeft className="h-4 w-4" />
                    Previous
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {pageNumbers.map((pageNum) => {
                  const active = pageNum === directory.page;
                  return (
                    <Link
                      key={pageNum}
                      to={buildBrandsHref({
                        category: filters.category,
                        letter: filters.letter,
                        q: filters.query || null,
                        page: pageNum,
                      })}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full font-mono text-sm tabular-nums transition-colors sm:min-h-[38px] sm:min-w-[38px]",
                        active
                          ? "bg-[hsl(var(--foreground))] font-semibold text-[hsl(var(--background))]"
                          : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:underline"
                      )}
                    >
                      {pageNum}
                    </Link>
                  );
                })}
              </div>

              <div>
                {directory.page < directory.totalPages ? (
                  <Link
                    to={buildBrandsHref({
                      category: filters.category,
                      letter: filters.letter,
                      q: filters.query || null,
                      page: directory.page + 1,
                    })}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[hsl(var(--border))] px-4 text-sm font-medium text-[hsl(var(--foreground))] transition-colors hover:border-[hsl(var(--foreground))]/40"
                  >
                    Next
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[hsl(var(--border))]/50 px-4 text-sm text-[hsl(var(--muted-foreground))]/50">
                    Next
                    <ArrowRight className="h-4 w-4" />
                  </span>
                )}
              </div>
            </nav>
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
              Free accounts include 500 extractions per month, full REST API
              access, Tailwind v4 and W3C Design Token exports, and Google-spec
              DESIGN.md generation.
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
            <Button
              asChild
              variant="outline"
              size="lg"
              className="h-12 cursor-pointer px-6"
            >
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
