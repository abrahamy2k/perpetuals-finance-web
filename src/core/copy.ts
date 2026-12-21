import type { Decimal } from "./decimal";
import { dollars, liquidationPrice, riskPercent } from "./format";
import type { RiskAssessment } from "./risk";
import type { Direction } from "./types";

/**
 * Lines the product writes from figures (flows.md §6 and §8): the confirmation banners shown after a
 * write that closes its sheet without a result screen, and the state label with its threshold.
 */

export type ConfirmationKind =
  | { readonly type: "closedPart"; readonly share: Decimal; readonly returned: Decimal }
  | { readonly type: "fundsAdded"; readonly amount: Decimal }
  | { readonly type: "orderCancelled"; readonly amount: Decimal }
  | { readonly type: "autoCloseSet" }
  | { readonly type: "autoCloseRemoved" };

export function confirmationBanner(kind: ConfirmationKind): string {
  switch (kind.type) {
    case "closedPart":
      return `Closed ${kind.share.times(100).toDecimalPlaces(0).toString()}%. ${dollars(kind.returned)} back to available.`;
    case "fundsAdded":
      return `${dollars(kind.amount)} added.`;
    case "orderCancelled":
      return `Order cancelled. ${dollars(kind.amount)} back to available.`;
    case "autoCloseSet":
      return "Auto close set.";
    case "autoCloseRemoved":
      return "Auto close removed.";
  }
}

/** The Caution threshold, after the word (Abraham, 21 Dec 2026): which reading set the state. */
export function cautionThreshold(assessment: RiskAssessment): string {
  return assessment.reason === "bufferUnder50" ? "lost over half of what it can lose" : "under 5% to liquidation";
}

/**
 * The state as words: nothing in Safe, "Caution · {threshold}" in grey, "Danger" (drawn with its
 * colour and triangle by the interface).
 */
export function stateLabel(assessment: RiskAssessment): string | undefined {
  if (assessment.state === "safe") return undefined;
  if (assessment.state === "danger") return "Danger";
  return `Caution · ${cautionThreshold(assessment)}`;
}

/** The short label rows carry (v2.3, so a row keeps two lines): "Caution · under 5%", "Caution · over half lost". */
export function rowStateLabel(assessment: RiskAssessment): string | undefined {
  if (assessment.state === "safe") return undefined;
  if (assessment.state === "danger") return "Danger";
  return assessment.reason === "bufferUnder50" ? "Caution · over half lost" : "Caution · under 5%";
}

/** One phrase where the distance and the price share a line (ticket, rows): "19.5% to liquidation at $150.55". */
export function distanceLine(distance: Decimal, liquidation: Decimal, direction: Direction): string {
  return `${riskPercent(distance)} to liquidation at ${liquidationPrice(liquidation, direction)}`;
}
