import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowUpRight, Check, Loader2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { ErrorAlert } from "~/components/error-alert";
import { MarketingLayout } from "~/components/marketing-layout";
import { useSession } from "~/lib/auth-client";
import {
  getBillingStatus,
  openBillingPortal,
  startCheckout,
  type BillingStatus,
  type PaidPlanTier,
  type PlanTier,
} from "~/lib/billing";
import { MESSAGE_FORM, openMessageForm } from "~/lib/support-chat";
import { trackSiteEvent } from "~/lib/analytics";
import { cn } from "~/lib/utils";

export function meta() {
  return [
    { title: "Pricing: Free Brand Extraction to Start | ExtractVibe" },
    {
      name: "description",
      content:
        "Extract brand kits for free. 500 extractions per month on the free plan. Starter ($19/mo) and Pro ($49/mo) plans for agencies and teams.",
    },
    {
      property: "og:title",
      content: "Pricing: Free Brand Extraction | ExtractVibe",
    },
    {
      property: "og:description",
      content:
        "Start extracting brand kits for free. 500/mo free, 5,000/mo Starter, unlimited Pro. No credit card required.",
    },
  ];
}

interface PlanFeature {
  text: string;
  included: boolean;
}

interface PlanCardConfig {
  tier: PlanTier;
  name: string;
  price: string;
  period: string;
  description: string;
  highlighted: boolean;
  features: PlanFeature[];
}

const PLANS: PlanCardConfig[] = [
  {
    tier: "free",
    name: "Free",
    price: "$0",
    period: "/month",
    description: "500 extractions every month on a verified device, or MIT self-host.",
    highlighted: false,
    features: [
      { text: "500 extractions per month", included: true },
      { text: "Full brand kit output", included: true },
      { text: "JSON, CSS, Tailwind, W3C tokens & DESIGN.md", included: true },
      { text: "API access & agent bootstrap", included: true },
      { text: "Community & GitHub support", included: true },
      { text: "Higher API rate limits", included: false },
      { text: "Unlimited monthly extractions", included: false },
      { text: "Priority support", included: false },
    ],
  },
  {
    tier: "starter",
    name: "Starter",
    price: "$19",
    period: "/month",
    description: "For freelancers and small teams needing 5,000 extractions a month.",
    highlighted: true,
    features: [
      { text: "5,000 extractions per month", included: true },
      { text: "Full brand kit output", included: true },
      { text: "All 6 export formats included", included: true },
      { text: "60 extractions/min & 300 reads/min", included: true },
      { text: "Email support", included: true },
      { text: "Manage or cancel anytime in Stripe Portal", included: true },
      { text: "Unlimited monthly extractions", included: false },
      { text: "Priority support", included: false },
    ],
  },
  {
    tier: "pro",
    name: "Pro",
    price: "$49",
    period: "/month",
    description: "For agencies and teams running continuous brand extraction at scale.",
    highlighted: false,
    features: [
      { text: "Unlimited extractions", included: true },
      { text: "Full brand kit output", included: true },
      { text: "All 6 export formats included", included: true },
      { text: "120 extractions/min & 600 reads/min", included: true },
      { text: "Priority support", included: true },
      { text: "Manage or cancel anytime in Stripe Portal", included: true },
      { text: "Unlimited API keys", included: true },
      { text: "Self-serve invoice downloads", included: true },
    ],
  },
];

export default function PricingPage() {
  const { data: session } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [busyPlan, setBusyPlan] = useState<PlanTier | "portal" | null>(null);
  const [error, setError] = useState("");

  const checkoutCanceled = searchParams.get("checkout") === "canceled";
  const requestedPlan = searchParams.get("plan");

  useEffect(() => {
    let active = true;
    getBillingStatus()
      .then((status) => {
        if (active) setBilling(status);
      })
      .catch(() => {
        // Leave billing null (graceful fallback)
      });
    return () => {
      active = false;
    };
  }, [session?.user?.id]);

  const billingEnabled = Boolean(billing?.enabled);
  const currentPlan: PlanTier = billing?.plan || "free";
  const hasPaidSub =
    billingEnabled &&
    Boolean(billing?.hasCustomer) &&
    currentPlan !== "free" &&
    (billing?.subscriptionStatus === "active" ||
      billing?.subscriptionStatus === "trialing" ||
      billing?.subscriptionStatus === "past_due");

  async function handleCheckout(tier: PaidPlanTier) {
    setError("");
    trackSiteEvent("pricing_checkout_click", tier);

    if (!session?.user) {
      navigate(`/sign-up?next=${encodeURIComponent(`/pricing?plan=${tier}`)}`);
      return;
    }

    if (hasPaidSub) {
      await handleManageBilling();
      return;
    }

    setBusyPlan(tier);
    try {
      const result = await startCheckout(tier);
      window.location.href = result.url;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not start checkout. Please try again."
      );
      setBusyPlan(null);
    }
  }

  async function handleManageBilling() {
    setError("");
    trackSiteEvent("pricing_portal_click", currentPlan);
    setBusyPlan("portal");
    try {
      const result = await openBillingPortal();
      window.location.href = result.url;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not open billing portal. Please try again."
      );
      setBusyPlan(null);
    }
  }

  function getPlanStatusLabel(plan: PlanCardConfig): string | null {
    if (session?.user && currentPlan === plan.tier) {
      return "Current plan";
    }
    if (plan.tier === "free") return "Available now";
    if (billingEnabled) {
      return plan.tier === "starter" ? "Most popular" : "Unlimited";
    }
    return "Launching soon";
  }

  return (
    <MarketingLayout>
      {/* Hero */}
      <section className="flex flex-col items-center justify-center px-6 py-20 md:py-28">
        <div className="mx-auto w-full max-w-3xl text-center">
          <h1 className="font-display text-4xl leading-[1.1] tracking-tight sm:text-5xl md:text-6xl">
            <span className="font-bold">Start free,</span>
            <br />
            <span className="font-normal text-[hsl(var(--muted-foreground))]">
              scale as you grow.
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-lg leading-relaxed text-[hsl(var(--muted-foreground))]">
            {billingEnabled
              ? "500 extractions per month free with no credit card required. Upgrade to Starter or Pro in one click and cancel anytime in the Stripe Billing Portal."
              : "500 extractions per month on the free plan. No credit card required. Self-serve paid billing launches soon; request access today or self-host the MIT repo."}
          </p>
          <p className="mt-4 text-sm text-[hsl(var(--muted-foreground))]">
            Comparing APIs?{" "}
            <Link
              to="/compare/brandfetch"
              onClick={() => trackSiteEvent("pricing_compare_brandfetch")}
              className="font-medium text-[hsl(var(--foreground))] underline underline-offset-4 hover:opacity-80"
            >
              See ExtractVibe vs Brandfetch (500/mo free vs 100 lifetime)
            </Link>
          </p>
        </div>
      </section>

      {/* Pricing Cards */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-7xl px-6 py-16 md:py-24">
          {checkoutCanceled && (
            <div className="mx-auto mb-8 max-w-2xl rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-5 py-4 text-sm text-[hsl(var(--muted-foreground))]">
              Checkout was canceled. No charges were made, and your account remains on the{" "}
              <span className="font-medium capitalize text-[hsl(var(--foreground))]">
                {currentPlan}
              </span>{" "}
              plan.
            </div>
          )}

          {error && (
            <div className="mx-auto mb-8 max-w-2xl">
              <ErrorAlert message={error} />
            </div>
          )}

          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {PLANS.map((plan) => {
              const isCurrent = Boolean(session?.user) && currentPlan === plan.tier;
              const isSelected = requestedPlan === plan.tier;
              const statusLabel = getPlanStatusLabel(plan);
              const isPaidTier = plan.tier !== "free";
              const tierAvailable =
                plan.tier === "starter"
                  ? Boolean(billing?.plans.starter.available)
                  : plan.tier === "pro"
                    ? Boolean(billing?.plans.pro.available)
                    : true;

              return (
                <div
                  key={plan.tier}
                  className={cn(
                    "flex flex-col rounded-2xl border p-8",
                    plan.highlighted || isCurrent || isSelected
                      ? "border-[hsl(var(--foreground))] shadow-sm"
                      : "border-[hsl(var(--border))]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-semibold">{plan.name}</h2>
                    {statusLabel && (
                      <span className="font-mono text-xs text-[hsl(var(--muted-foreground))]">
                        {statusLabel}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="font-display text-5xl font-bold tracking-tight tabular-nums">
                      {plan.price}
                    </span>
                    <span className="text-sm text-[hsl(var(--muted-foreground))]">
                      {plan.period}
                    </span>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                    {plan.description}
                  </p>

                  {/* Action button */}
                  {!isPaidTier ? (
                    <Button
                      asChild
                      variant={isCurrent ? "outline" : "default"}
                      className="mt-8 h-12 w-full cursor-pointer"
                    >
                      <Link
                        to={session?.user ? "/dashboard" : "/sign-up"}
                        onClick={() => trackSiteEvent("pricing_cta_free")}
                      >
                        {session?.user ? "Open dashboard" : "Get started free"}
                        <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  ) : billingEnabled && tierAvailable ? (
                    isCurrent ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-8 h-12 w-full cursor-pointer"
                        disabled={busyPlan !== null}
                        onClick={handleManageBilling}
                      >
                        {busyPlan === "portal" ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Opening portal...
                          </>
                        ) : (
                          <>
                            Manage billing
                            <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                          </>
                        )}
                      </Button>
                    ) : hasPaidSub ? (
                      <Button
                        type="button"
                        variant={plan.highlighted ? "default" : "outline"}
                        className="mt-8 h-12 w-full cursor-pointer"
                        disabled={busyPlan !== null}
                        onClick={handleManageBilling}
                      >
                        {busyPlan === "portal" ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Opening portal...
                          </>
                        ) : (
                          <>
                            Switch plan in portal
                            <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant={plan.highlighted ? "default" : "outline"}
                        className="mt-8 h-12 w-full cursor-pointer"
                        disabled={busyPlan !== null}
                        onClick={() => handleCheckout(plan.tier as PaidPlanTier)}
                      >
                        {busyPlan === plan.tier ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Redirecting to Stripe...
                          </>
                        ) : (
                          <>
                            Upgrade to {plan.name}
                            <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                          </>
                        )}
                      </Button>
                    )
                  ) : (
                    <Button
                      asChild
                      variant={plan.highlighted ? "default" : "outline"}
                      className="mt-8 h-12 w-full cursor-pointer"
                    >
                      <a
                        href={MESSAGE_FORM}
                        onClick={(event) => {
                          trackSiteEvent("pricing_cta_early_access", plan.tier);
                          openMessageForm(event);
                        }}
                      >
                        Request early access
                        <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                      </a>
                    </Button>
                  )}

                  <ul className="mt-8 flex-1 space-y-3 border-t border-[hsl(var(--border))] pt-6">
                    {plan.features.map((feature) => (
                      <li
                        key={feature.text}
                        className={cn(
                          "flex items-start gap-3 text-sm",
                          feature.included
                            ? "text-[hsl(var(--foreground))]"
                            : "text-[hsl(var(--muted-foreground))] line-through"
                        )}
                      >
                        <Check
                          className={cn(
                            "mt-0.5 h-4 w-4 shrink-0",
                            feature.included
                              ? "text-[hsl(var(--foreground))]"
                              : "text-[hsl(var(--muted-foreground))]"
                          )}
                        />
                        {feature.text}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-3xl px-6 py-20 md:py-28">
          <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Frequently asked questions
          </h2>
          <div className="mt-8 divide-y divide-[hsl(var(--border))]">
            {[
              {
                q: "What counts as one extraction?",
                a: "Each URL you submit for brand analysis counts as one extraction, regardless of how many data points are returned. Cached lookups at /api/brand/:domain and public exports do not spend credits.",
              },
              {
                q: "How do upgrades and cancellations work?",
                a: "Upgrades take effect immediately after Stripe Checkout completes. You can change plans, download invoices, or cancel anytime in the Stripe Billing Portal from Dashboard -> Usage. Canceled plans stay active until the end of the current billing period.",
              },
              {
                q: "Can I self-host for free?",
                a: "Yes. ExtractVibe is open source under the MIT license. Clone github.com/seangeng/extractvibe and deploy on your own Cloudflare account.",
              },
              {
                q: "Do unused extractions roll over?",
                a: "No. Monthly extraction credits reset at the start of each billing cycle. Pro removes monthly extraction caps completely.",
              },
            ].map((item) => (
              <details key={item.q} className="group py-5">
                <summary className="flex min-h-[44px] cursor-pointer items-center justify-between text-base font-medium transition-colors hover:text-[hsl(var(--muted-foreground))] [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span className="ml-4 shrink-0 text-[hsl(var(--muted-foreground))] transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2 max-w-2xl leading-relaxed text-[hsl(var(--muted-foreground))]">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-[hsl(var(--border))]">
        <div className="mx-auto max-w-7xl px-6 py-20 md:py-28">
          <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <h2 className="font-display text-4xl leading-[1.05] tracking-tight md:text-5xl lg:text-6xl">
              <span className="font-bold">Start extracting</span>{" "}
              <span className="font-normal text-[hsl(var(--muted-foreground))]">
                for free.
              </span>
            </h2>
            <Button asChild size="lg" className="h-12 shrink-0 cursor-pointer px-8">
              <Link to={session?.user ? "/dashboard" : "/sign-up"}>
                {session?.user ? "Open dashboard" : "Get started free"}
                <ArrowUpRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
}
