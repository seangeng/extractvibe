import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import {
  Zap,
  TrendingUp,
  Loader2,
  ArrowUpRight,
  Check,
  CreditCard,
  AlertCircle,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { CodeBlock } from "~/components/docs/code-block";
import { CreditNote } from "~/components/credit-note";
import { ErrorAlert } from "~/components/error-alert";
import { api } from "~/lib/api";
import {
  getBillingStatus,
  openBillingPortal,
  startCheckout,
  type BillingStatus,
  type PaidPlanTier,
} from "~/lib/billing";
import { loadCredits, type Credits } from "~/lib/credits";
import { trackSiteEvent } from "~/lib/analytics";
import type { Extraction } from "~/lib/types";

export function meta() {
  return [{ title: "Usage and Billing | ExtractVibe" }];
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function UsagePage() {
  const [searchParams] = useSearchParams();
  const [credits, setCredits] = useState<number | null>(null);
  const [plan, setPlan] = useState<string>("free");
  const [monthlyAllowance, setMonthlyAllowance] = useState(500);
  const [note, setNote] = useState<Credits["note"]>(null);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [extractions, setExtractions] = useState<Extraction[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<"starter" | "pro" | "portal" | null>(null);
  const [billingError, setBillingError] = useState("");

  const checkoutSuccess = searchParams.get("checkout") === "success";
  const checkoutPlan = searchParams.get("plan");

  useEffect(() => {
    async function fetchData() {
      try {
        const [creditsRes, historyRes, billingRes] = await Promise.allSettled([
          loadCredits(),
          api.get<{ extractions: Extraction[] }>("/api/extract/history"),
          getBillingStatus(),
        ]);

        if (creditsRes.status === "fulfilled") {
          setCredits(creditsRes.value.credits);
          setPlan(creditsRes.value.plan || "free");
          setMonthlyAllowance(creditsRes.value.monthlyAllowance);
          setNote(creditsRes.value.note);
        }
        if (historyRes.status === "fulfilled") {
          setExtractions(historyRes.value.extractions || []);
        }
        if (billingRes.status === "fulfilled") {
          setBilling(billingRes.value);
          if (billingRes.value.plan) {
            setPlan(billingRes.value.plan);
          }
        }
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  const isUnlimited = plan === "pro" || Boolean(billing?.unlimited);
  const safeAllowance = monthlyAllowance > 0 ? monthlyAllowance : 500;
  const creditsUsed = !isUnlimited && credits != null ? Math.max(0, safeAllowance - credits) : 0;
  const progressPct =
    !isUnlimited && credits != null
      ? Math.max(0, Math.min(100, Math.round((credits / safeAllowance) * 100)))
      : 100;

  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const extractionsThisMonth = extractions.filter(
    (e) => new Date(e.createdAt) >= thisMonthStart
  ).length;

  const planLabel =
    plan === "free" ? "Free" : plan.charAt(0).toUpperCase() + plan.slice(1);
  const renewalDate = formatDate(billing?.currentPeriodEnd ?? null);
  const isPastDue = billing?.subscriptionStatus === "past_due";
  const hasPaidSubscription =
    plan !== "free" &&
    Boolean(billing?.hasCustomer) &&
    billing?.subscriptionStatus !== "canceled";

  async function handleUpgrade(target: PaidPlanTier) {
    setBillingError("");
    setBusyAction(target);
    trackSiteEvent("usage_upgrade_click", target);
    try {
      const res = await startCheckout(target);
      window.location.href = res.url;
    } catch (err) {
      setBillingError(
        err instanceof Error ? err.message : "Could not start Stripe Checkout."
      );
      setBusyAction(null);
    }
  }

  async function handlePortal() {
    setBillingError("");
    setBusyAction("portal");
    trackSiteEvent("usage_portal_click", plan);
    try {
      const res = await openBillingPortal();
      window.location.href = res.url;
    } catch (err) {
      setBillingError(
        err instanceof Error ? err.message : "Could not open Stripe Billing Portal."
      );
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-[hsl(var(--muted-foreground))]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl font-bold">Usage and billing</h1>
        <p className="mt-1 text-[hsl(var(--muted-foreground))]">
          Track monthly extraction credits and manage your subscription.
        </p>
      </div>

      {checkoutSuccess && (
        <div className="flex items-start gap-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3.5 text-sm">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--success))]" />
          <div>
            <p className="font-medium text-[hsl(var(--foreground))]">
              Subscription updated{checkoutPlan ? ` to ${checkoutPlan}` : ""}.
            </p>
            <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">
              Your account allowance refreshes as soon as Stripe confirms payment. Refresh in a
              few seconds if your previous balance is still shown.
            </p>
          </div>
        </div>
      )}

      {isPastDue && (
        <div className="flex flex-col gap-3 rounded-xl border border-[hsl(var(--destructive))]/40 bg-[hsl(var(--destructive))]/5 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-[hsl(var(--destructive))]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Payment past due</p>
              <p className="mt-0.5 text-xs">
                Update your card in the Stripe Billing Portal to keep your {planLabel} quota.
              </p>
            </div>
          </div>
          {billing?.enabled && billing?.hasCustomer && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="min-h-[44px] shrink-0 cursor-pointer sm:min-h-[36px]"
              disabled={busyAction !== null}
              onClick={handlePortal}
            >
              Update payment method
            </Button>
          )}
        </div>
      )}

      {billingError && <ErrorAlert message={billingError} />}

      <CreditNote note={note} />

      {/* Plan Info */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Current plan</CardTitle>
              <CardDescription className="mt-1">
                {renewalDate
                  ? billing?.cancelAtPeriodEnd
                    ? `Cancels on ${renewalDate}`
                    : `Renews on ${renewalDate}`
                  : "Monthly extraction allowance and billing status"}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {billing?.subscriptionStatus && plan !== "free" && (
                <Badge
                  variant={isPastDue ? "destructive" : "outline"}
                  className="text-xs capitalize"
                >
                  {billing.cancelAtPeriodEnd
                    ? "Canceling"
                    : billing.subscriptionStatus.replace("_", " ")}
                </Badge>
              )}
              <Badge variant="secondary" className="text-sm">
                {planLabel}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Credit Balance */}
          {isUnlimited ? (
            <div className="border-t border-[hsl(var(--border))] pt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[hsl(var(--muted-foreground))]">Monthly quota</span>
                <span className="font-semibold">Unlimited</span>
              </div>
              <p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">
                Pro includes unlimited monthly brand extractions (up to 120 extractions/min).
              </p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-[hsl(var(--muted-foreground))]">Credits remaining</span>
                <span className="font-medium tabular-nums">
                  {credits != null ? credits.toLocaleString() : "0"} /{" "}
                  {safeAllowance.toLocaleString()}
                </span>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[hsl(var(--muted))]">
                <div
                  className="h-full rounded-full bg-[hsl(var(--foreground))] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">
                {creditsUsed.toLocaleString()} of {safeAllowance.toLocaleString()} credits used
                this billing period. Credits reset monthly.
              </p>
            </div>
          )}

          {/* Metrics strip (hairline divided, no nested boxes) */}
          <div className="grid grid-cols-2 divide-x divide-[hsl(var(--border))] border-t border-[hsl(var(--border))] pt-5">
            <div className="pr-4">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                <Zap className="h-3.5 w-3.5" />
                <span>{isUnlimited ? "Plan tier" : "Credits used"}</span>
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {isUnlimited ? "Unlimited" : creditsUsed.toLocaleString()}
              </p>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                {isUnlimited ? "no monthly cap" : "this period"}
              </p>
            </div>
            <div className="pl-6">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Extractions</span>
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{extractionsThisMonth}</p>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">this month</p>
            </div>
          </div>

          {/* Manage Billing or Upgrade row */}
          <div className="flex flex-col gap-3 border-t border-[hsl(var(--border))] pt-5 sm:flex-row sm:items-center sm:justify-between">
            {hasPaidSubscription && billing?.enabled ? (
              <>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Switch plans, update your card, download invoices, or cancel anytime in Stripe.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] shrink-0 cursor-pointer sm:min-h-[36px]"
                  disabled={busyAction !== null}
                  onClick={handlePortal}
                >
                  {busyAction === "portal" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Opening portal...
                    </>
                  ) : (
                    <>
                      <CreditCard className="h-4 w-4" />
                      Manage billing
                    </>
                  )}
                </Button>
              </>
            ) : billing?.enabled ? (
              <>
                <div className="text-xs text-[hsl(var(--muted-foreground))]">
                  Need more than 500 extractions/month? Upgrade via Stripe Checkout and cancel
                  anytime.
                </div>
                <div className="flex flex-wrap gap-2">
                  {billing.plans.starter.available && (
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-[44px] cursor-pointer sm:min-h-[36px]"
                      disabled={busyAction !== null}
                      onClick={() => handleUpgrade("starter")}
                    >
                      {busyAction === "starter" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Starter ($19/mo)
                          <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                        </>
                      )}
                    </Button>
                  )}
                  {billing.plans.pro.available && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[44px] cursor-pointer sm:min-h-[36px]"
                      disabled={busyAction !== null}
                      onClick={() => handleUpgrade("pro")}
                    >
                      {busyAction === "pro" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Pro ($49/mo)
                          <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Need higher monthly volume? View plans or self-host the MIT repository.
                </p>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-[44px] shrink-0 cursor-pointer sm:min-h-[36px]"
                >
                  <Link to="/pricing">
                    View plans
                    <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <details>
            <summary className="cursor-pointer text-sm font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]">
              Check credits via API
            </summary>
            <div className="mt-3 space-y-3">
              <CodeBlock
                code={`# Check your credit balance
curl https://extractvibe.com/api/credits \\
  -H "x-api-key: ev_your_key"

# Response: { "credits": 47, "plan": "free", "monthlyAllowance": 500 }`}
                language="bash"
                title="Credits endpoint"
              />
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
