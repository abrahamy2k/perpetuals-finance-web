import type { Decimal } from "./decimal";
import { ZERO, exact, max } from "./decimal";

/**
 * Add funds, W2 (flows.md §7 and §8). The demo credits USDC at once; nothing real moves. Available
 * can reach $10,000.00; above that the sheet says how much can still be added.
 */
export const AVAILABLE_CAP = exact("10000");
export const ADD_FUNDS_PRESETS: readonly Decimal[] = [exact("100"), exact("500"), exact("1000")];

export type AddFundsCheck = { readonly type: "valid"; readonly availableAfter: Decimal } | { readonly type: "limitReached"; readonly room: Decimal };

export function roomToCap(available: Decimal): Decimal {
  return max(AVAILABLE_CAP.minus(available), ZERO);
}

export function checkAddFunds(amount: Decimal, available: Decimal): AddFundsCheck {
  const after = available.plus(amount);
  return after.greaterThan(AVAILABLE_CAP) ? { type: "limitReached", room: roomToCap(available) } : { type: "valid", availableAfter: after };
}

export type AddFundsOutcome = "added" | "failed" | "unknown";

export function isAddFundsOutcome(value: string | undefined): value is AddFundsOutcome {
  return value === "added" || value === "failed" || value === "unknown";
}
