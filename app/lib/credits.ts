import { api } from "~/lib/api";
import { visitRequestId } from "~/lib/visit";

export interface Credits {
  credits: number;
  plan: string;
  monthlyAllowance: number;
  /** Why the account has fewer than the 500 free credits. */
  note?: "device_used" | "not_checked" | null;
}

/**
 * The credits of this account. While it does not have the 500 free ones, it also
 * sends the ID of this page view: the server gives them to a new device.
 */
export async function loadCredits(): Promise<Credits> {
  const credits = await api.get<Credits>("/api/credits");
  if (credits.plan !== "free" || credits.monthlyAllowance >= 500) return credits;
  const requestId = await visitRequestId();
  return api.post<Credits>("/api/credits", { requestId }).catch(() => credits);
}
