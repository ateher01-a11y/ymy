import { convertKnown } from "@/lib/money";

/** Corporate buying rules: which orders by which people wait for a manager's approval. */
export type ApprovalRule = { role: string; spendLimit: unknown; approvalLimit: unknown; budgetCurrency: string | null };

export const budgetCurrencyOf = (c: { budgetCurrency: string | null }) => c.budgetCurrency || "USD";

/**
 * An order waits for approval when a plain member places it and its amount, in the company's budget currency,
 * is above the member's own limit or, without one, the company's approval limit. Owners and admins never wait.
 * Without an exchange rate the amount can't be compared with the limit, so a person decides.
 */
export function needsApproval(r: ApprovalRule, amount: number, currency: string, rates: Record<string, number>): boolean {
  if (r.role === "owner" || r.role === "admin") return false;
  const limit = r.spendLimit != null ? Number(r.spendLimit) : r.approvalLimit != null ? Number(r.approvalLimit) : null;
  if (limit == null) return false;
  const inBudget = convertKnown(amount, currency, budgetCurrencyOf(r), rates);
  return inBudget == null || inBudget > limit + 0.005;
}

/** Deals the seller must not see yet: waiting for, or refused by, the buyer's manager. */
export const sellerVisible = { approval: null };
