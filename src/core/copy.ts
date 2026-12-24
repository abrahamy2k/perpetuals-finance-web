import type { Decimal } from "./decimal";
import { cents } from "./decimal";
import { dollars, effectiveLeverage, liquidationPrice, percent, price, riskPercent, shareText } from "./format";
import type { PositionSnapshot } from "./position";
import type { RiskAssessment } from "./risk";
import type { OrderPreview } from "./ticket";
import type { Direction } from "./types";

/**
 * Lines the product writes from figures: the confirmation banners shown after a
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
      return `Closed ${shareText(kind.share)}. ${dollars(kind.returned)} back to available.`;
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

/** The ticket's note when available does not cover the order, on its own or with its fee. */
export function availableNote(issue: { readonly available: Decimal; readonly needed?: Decimal | undefined }): string {
  const needs = issue.needed ? ` This order needs ${dollars(issue.needed)} with its fee.` : "";
  return `You have ${dollars(issue.available)} available.${needs}`;
}

/** The Caution threshold, after the word: which reading set the state. */
export function cautionThreshold(assessment: RiskAssessment): string {
  return assessment.reason === "bufferUnder50" ? "lost over half of what it can lose" : "under 5% to liquidation";
}

/**
 * The state as words: nothing while no warning applies, "Caution · {threshold}" in grey, "Danger" (drawn with its
 * colour and triangle by the interface). No state is called safe: a distance to liquidation promises nothing.
 */
export function stateLabel(assessment: RiskAssessment): string | undefined {
  if (assessment.state === "safe") return undefined;
  if (assessment.state === "danger") return "Danger";
  return `Caution · ${cautionThreshold(assessment)}`;
}

/** The short label, wherever the figure is beside it: "Caution · under 5%", "Caution · over half lost". */
export function rowStateLabel(assessment: RiskAssessment): string | undefined {
  if (assessment.state === "safe") return undefined;
  if (assessment.state === "danger") return "Danger";
  return assessment.reason === "bufferUnder50" ? "Caution · over half lost" : "Caution · under 5%";
}

/** What a reading says, aloud or in a row, while neither Caution nor Danger applies. */
export const NO_WARNING = "No warning";

/**
 * How far the market has gone in a day, to read the distance against: "SOL down 4.80% in 24h". It stands under the
 * meter where a warning would, while there is none. Nothing when the venue gave no previous price.
 */
export function dayMoveLabel(baseAsset: string, change24h: Decimal | undefined): string | undefined {
  if (!change24h) return undefined;
  if (change24h.isZero()) return `${baseAsset} flat in 24h`;
  return `${baseAsset} ${change24h.isNegative() ? "down" : "up"} ${percent(change24h.abs())} in 24h`;
}

/**
 * The line under the meter: the warning and, only when the figure beside it does not say it, its cause. With no
 * warning it is the day's move, when the caller has one.
 */
export function meterStateLabel(assessment: RiskAssessment, dayMove?: string): string | undefined {
  if (assessment.state === "danger") return assessment.reason === "bufferUnder20" ? "Danger · over 80% lost" : "Danger";
  return rowStateLabel(assessment) ?? dayMove;
}

/**
 * A long at 1X, or one whose margin has grown to its size, can only be liquidated at zero: it has no liquidation price
 * and all of the price between the two.
 */
export function hasLiquidationPrice(liquidation: Decimal): boolean {
  return liquidation.greaterThan(0);
}

/** The distance, as every reading of a position shows it. */
export function distanceText(distance: Decimal, liquidation: Decimal): string {
  return hasLiquidationPrice(liquidation) ? riskPercent(distance) : "100%";
}

/** A liquidation price in a row of its own. */
export function liquidationText(liquidation: Decimal, direction: Direction): string {
  return hasLiquidationPrice(liquidation) ? liquidationPrice(liquidation, direction) : "None";
}

/** The reading as one sentence, for a screen reader: what the figure, its two lines and the state say together. */
export function readingSentence(distance: Decimal, liquidation: Decimal, direction: Direction, assessment: RiskAssessment): string {
  const where = hasLiquidationPrice(liquidation) ? `Liquidation price ${liquidationPrice(liquidation, direction)}` : "No liquidation price";
  const cause = assessment.state === "caution" ? `, ${cautionThreshold(assessment)}` : assessment.reason === "bufferUnder20" ? ", over 80% lost" : "";
  const word = assessment.state === "safe" ? NO_WARNING : assessment.state === "caution" ? "Caution" : "Danger";
  return `${distanceText(distance, liquidation)} to liquidation. ${where}. ${word}${cause}.`;
}

/** One phrase where the distance and the price share a line (ticket, rows): "19.5% to liquidation at $150.55". */
export function distanceLine(distance: Decimal, liquidation: Decimal, direction: Direction): string {
  if (!hasLiquidationPrice(liquidation)) return `${distanceText(distance, liquidation)} to liquidation`;
  return `${riskPercent(distance)} to liquidation at ${liquidationPrice(liquidation, direction)}`;
}

/** The State row word: the row label, or "No warning" (Caution never without its threshold). */
export function stateRowWord(assessment: RiskAssessment): string {
  return rowStateLabel(assessment) ?? NO_WARNING;
}

/** What clears every warning, shown only in Add margin under the preview while Clear warning is chosen. */
export const CLEAR_RULE = "To clear the warning: at least 5.5% to liquidation and under 45% lost";

/** The Add margin preview: the card's two lines and the two key value rows. */
export interface AddMarginPreviewCopy {
  /** Line 1, one unbroken phrase: "2.9% to liquidation". Line 2: the short label, none without a warning. */
  readonly cardLines: readonly [string, string | undefined];
  readonly leverageRow: string;
  readonly stateRow: string;
}

export function addMarginPreviewCopy(before: PositionSnapshot, after: PositionSnapshot): AddMarginPreviewCopy {
  return {
    cardLines: [`${riskPercent(after.risk.distanceToLiquidation)} to liquidation`, rowStateLabel(after.assessment)],
    leverageRow: `${effectiveLeverage(before.effectiveLeverage)} → ${effectiveLeverage(after.effectiveLeverage)}`,
    stateRow: `${stateRowWord(before.assessment)} → ${stateRowWord(after.assessment)}`,
  };
}

/** The Add margin result: the headline, then what changed and what did not. */
export function marginAddedResult(amount: Decimal, after: PositionSnapshot): { readonly headline: string; readonly note: string } {
  return {
    headline: `${dollars(amount)} added. ${
      hasLiquidationPrice(after.liquidationPrice) ? `Liquidation now ${liquidationPrice(after.liquidationPrice, after.position.direction)}.` : "No liquidation price now."
    }`,
    note: "PnL in dollars stays the same.",
  };
}

/** A limit the market is already past: what is wrong, which the venue's refusal says too, and the two ways out. */
export function limitPassedText(asset: string, direction: Direction, limit: Decimal): { readonly said: string; readonly fix: string } {
  return direction === "long"
    ? { said: `${asset} is already below ${price(limit)}.`, fix: "Set a lower price or use Market." }
    : { said: `${asset} is already above ${price(limit)}.`, fix: "Set a higher price or use Market." };
}

/** The notice on a ticket for a market and side already open, counting the open ones. */
export function secondPositionNotice(asset: string, direction: Direction, openCount: number): string {
  return openCount <= 1
    ? `This opens a second ${asset} ${direction}.`
    : `You have ${openCount} ${asset} ${direction}s. This opens another.`;
}

const limitName = (order: Pick<OrderPreview, "marketSymbol" | "direction">) => `${order.marketSymbol.replace(/-USD$/, "")} limit ${order.direction}`;

/** A resting limit has filled: said wherever the person is. */
export function limitFilledText(order: OrderPreview): string {
  return `${limitName(order)} filled at ${price(order.entryPrice)}.`;
}

/** The price reached a limit whose fee does not fit in available: it is cancelled and its margin comes back. */
export function limitFeeUnpaidText(order: OrderPreview): string {
  return `${limitName(order)} cancelled. Not enough available for its ${dollars(cents(order.fee))} fee. ${dollars(order.margin)} back to available.`;
}

/** The Close button: the share alone. What it gives is the line above it. */
export function closeButton(share: Decimal): string {
  return `Close ${shareText(share)}`;
}
