import type { AutoCloseBasis } from "./autoCloseForm";
import { autoCloseMessage, priceForReturn, returnForPrice } from "./autoCloseForm";
import type { Decimal } from "./decimal";
import { exact } from "./decimal";
import { liquidationPrice, price as priceText } from "./format";
import { checkAutoClose } from "./ticket";

/**
 * Auto close by hand: each line rests on a round return, 5% apart, so a drag moves in whole steps. The rules for a
 * typed price decide how far a line may go, and what is shown is always the price the step rounds to. Anything in
 * between is typed. Mirrored by the Swift core.
 */
export type AutoCloseSide = "takeProfit" | "stopLoss";

export const RETURN_STEP = exact("0.05");
/** The most a position can lose is its margin. */
const BOTTOM_STEP = -20;
/** The scale reaches the largest take profit chip, +100%, or 50% past a gain that is already near it. */
const TOP_STEP = 20;
const ROOM_STEPS = 10;
/** A higher top comes in jumps of 25%, so the scale does not creep with the price. */
const TOP_JUMP = 5;

export interface DragRange {
  /** Steps of 5%: the line may rest on `low` to `high`, both included. */
  readonly low: number;
  readonly high: number;
}

export const priceAtStep = (step: number, basis: AutoCloseBasis): Decimal => priceForReturn(RETURN_STEP.times(step), basis);
const stepsAt = (price: Decimal, basis: AutoCloseBasis): number => returnForPrice(price, basis).dividedBy(RETURN_STEP).toNumber();

/** The highest step on the scale at the current price. */
export function topStep(basis: AutoCloseBasis): number {
  return Math.max(TOP_STEP, Math.ceil((stepsAt(basis.referencePrice, basis) + ROOM_STEPS) / TOP_JUMP) * TOP_JUMP);
}

/** A stop that reads the same as the liquidation price beside it would look like one that is set on it. */
function readsAsLiquidation(price: Decimal, basis: AutoCloseBasis): boolean {
  return priceText(price) === liquidationPrice(basis.liquidationPrice, basis.direction);
}

function allowed(side: AutoCloseSide, step: number, basis: AutoCloseBasis): boolean {
  const price = priceAtStep(step, basis);
  // A short at low leverage reaches zero before its return runs out: there is no price past it.
  if (price.lessThanOrEqualTo(0) || checkAutoClose({ ...basis, autoClose: { [side]: price } }).issues.length > 0) return false;
  return side === "takeProfit" || !readsAsLiquidation(price, basis);
}

/**
 * Where the line may rest, by the rules of the core: a take profit on the far side of the current price, a stop loss
 * between the current price and liquidation, and apart from it as it is shown. The entry is no limit: a stop past it
 * keeps part of a gain.
 * Nothing when no step fits, as for a stop on a position that has almost reached its liquidation price.
 */
export function dragRange(side: AutoCloseSide, basis: AutoCloseBasis): DragRange | undefined {
  let range: DragRange | undefined;
  for (let step = BOTTOM_STEP; step <= topStep(basis); step += 1) if (allowed(side, step, basis)) range = { low: range?.low ?? step, high: step };
  return range;
}

/** The price is so near liquidation that no step fits a stop loss between them. */
export const NO_STOP_FITS = "Too close to drag a stop loss. Type it.";

export interface DragStop {
  readonly step: number;
  /** The line the finger ran into, if it asked for more than the rules allow, and what they say. */
  readonly against: "liquidation" | "current" | undefined;
  readonly reason: string | undefined;
}

/** The step for a return under the finger, held inside the range, and why it was held. */
export function dragTo(side: AutoCloseSide, target: number, basis: AutoCloseBasis, range: DragRange): DragStop {
  const wanted = Math.round(target / RETURN_STEP.toNumber());
  const step = Math.min(range.high, Math.max(range.low, wanted));
  // Inside the range, or a take profit at the top of the scale: a higher one is typed.
  if (wanted === step || (side === "takeProfit" && wanted > step)) return { step, against: undefined, reason: undefined };
  // The first step that is refused, so the reason holds still while the finger goes on.
  const refused = priceAtStep(step + Math.sign(wanted - step), basis);
  const against = side === "stopLoss" && wanted < step ? "liquidation" : "current";
  const [issue] = checkAutoClose({ ...basis, autoClose: { [side]: refused } }).issues;
  const why = issue ?? (against === "liquidation" ? { type: "stopLossBeyondLiquidation" as const, liquidationPrice: basis.liquidationPrice } : undefined);
  return { step, against, reason: why && autoCloseMessage(why, basis) };
}

/**
 * The step a key moves to: the next one whose price is another price. At high leverage on a price shown in cents,
 * several steps round to the same one.
 */
export function nextStep(value: Decimal, by: 1 | -1, basis: AutoCloseBasis, range: DragRange): number {
  const at = stepsAt(value, basis);
  let step = by > 0 ? Math.floor(at) : Math.ceil(at);
  do step += by;
  while ((by > 0 ? step < range.high : step > range.low) && !isPast(priceAtStep(step, basis), value, by, basis));
  return step;
}

function isPast(price: Decimal, from: Decimal, by: 1 | -1, basis: AutoCloseBasis): boolean {
  return returnForPrice(price, basis).comparedTo(returnForPrice(from, basis)) === by;
}

/** Where a line that is not set waits: near the entry, on its own side, two steps clear of the current price. */
export function restStep(side: AutoCloseSide, range: DragRange): number {
  return side === "takeProfit" ? Math.min(range.high, Math.max(2, range.low + 2)) : Math.max(range.low, Math.min(-2, range.high - 2));
}
