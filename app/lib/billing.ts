import { api } from "~/lib/api";

export type PlanTier = "free" | "starter" | "pro";
export type PaidPlanTier = "starter" | "pro";

export interface BillingPlanInfo {
  tier: PlanTier;
  name: string;
  priceMonthlyUsd: number;
  monthlyAllowance: number | null;
  unlimited: boolean;
  available?: boolean;
}

export interface BillingStatus {
  enabled: boolean;
  authenticated: boolean;
  plan: PlanTier;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  unlimited: boolean;
  credits: number | null;
  monthlyAllowance: number | null;
  plans: {
    free: BillingPlanInfo;
    starter: BillingPlanInfo;
    pro: BillingPlanInfo;
  };
}

export async function getBillingStatus(): Promise<BillingStatus> {
  return api.get<BillingStatus>("/api/v1/billing/status");
}

export async function startCheckout(plan: PaidPlanTier): Promise<{ url: string; sessionId: string }> {
  return api.post<{ url: string; sessionId: string }>("/api/v1/billing/checkout", { plan });
}

export async function openBillingPortal(): Promise<{ url: string }> {
  return api.post<{ url: string }>("/api/v1/billing/portal", {});
}

/**
 * Only allow relative same-origin redirect targets (prevents open redirects on ?next=).
 */
export function getSafeNextPath(raw: string | null, fallback = "/dashboard"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return fallback;
  }
  return raw;
}
