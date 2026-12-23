import type { Decimal } from "./decimal";
import { exact, rounded } from "./decimal";
import { liquidationPrice, price, priceScale, signedDollars, signedPercent } from "./format";
import * as TradingMath from "./math";
import type { TicketIssue } from "./ticket";
import type { Direction } from "./types";

/**
 * The Auto close sheet: each side takes a price or a return on margin, and
 * the two stay linked. Returns are fractions (+50% is 0.5); the stop loss return is negative.
 */

export const TAKE_PROFIT_CHIPS: readonly Decimal[] = [exact("0.1"), exact("0.25"), exact("0.5"), exact("1")];
export const STOP_LOSS_CHIPS: readonly Decimal[] = [exact("-0.1"), exact("-0.25"), exact("-0.5")];

export interface AutoCloseBasis {
  readonly direction: Direction;
  /** Mark for a market ticket, limit price for a limit ticket. */
  readonly referencePrice: Decimal;
  readonly leverage: number;
  readonly liquidationPrice: Decimal;
  /** Unknown until an amount is typed; the dollar results wait for it. */
  readonly size?: Decimal | undefined;
  /**
   * An open position's entry: returns and results are measured from it, while the rules check the mark.
   * A ticket leaves it out, since its entry is the reference price.
   */
  readonly entryPrice?: Decimal | undefined;
  /**
   * An open position's margin now. With the size, returns are measured on it, so a
   * position that took margin reads its return on the larger margin, as its row and its detail do.
   */
  readonly margin?: Decimal | undefined;
}

const returnBase = (basis: AutoCloseBasis): Decimal => basis.entryPrice ?? basis.referencePrice;

/** The price for a return, at the decimals the price shows: +50% at 5X on $187.01 is $205.71. */
export function priceForReturn(target: Decimal, basis: AutoCloseBasis): Decimal {
  const exactPrice = exactPriceForReturn(target, basis);
  return rounded(exactPrice, priceScale(exactPrice));
}

/** The price for a return before display rounding: on the margin now when the basis has it, else on the leverage. */
export function exactPriceForReturn(target: Decimal, basis: AutoCloseBasis): Decimal {
  if (basis.margin !== undefined && basis.size !== undefined) {
    return TradingMath.priceForReturnOnMarginNow(target, basis.direction, returnBase(basis), basis.margin, basis.size);
  }
  return TradingMath.priceForReturnOnMargin(target, basis.direction, returnBase(basis), basis.leverage);
}

export function returnForPrice(value: Decimal, basis: AutoCloseBasis): Decimal {
  if (basis.margin !== undefined && basis.size !== undefined) {
    return TradingMath.returnOnMarginNowAtPrice(value, basis.direction, returnBase(basis), basis.margin, basis.size);
  }
  return TradingMath.returnOnMarginAtPrice(value, basis.direction, returnBase(basis), basis.leverage);
}

/** `+50%`, `−25%`, `−112.32%`: the return as the field shows it. */
export function returnText(value: Decimal): string {
  return signedPercent(value);
}

/** "+$35.00 before fees" or "−$17.50 before fees" at a price, once the size is known. */
export function resultAt(value: Decimal, basis: AutoCloseBasis): string | undefined {
  if (basis.size === undefined || basis.size.isZero()) return undefined;
  const pnl = TradingMath.unrealisedPnLForSize(basis.direction, basis.size, returnBase(basis), value);
  return `${signedDollars(pnl)} before fees`;
}

/** The same where neither field is beside it, on the ticket and on Review: it names which of the two is wrong. */
export function autoCloseNotice(issue: TicketIssue, basis: AutoCloseBasis, isLimit = false): string | undefined {
  const side = issue.type === "takeProfitWrongSide" ? "take profit" : "stop loss";
  return autoCloseMessage(issue, basis, isLimit)?.replace(/^Set it/, `Set the ${side}`).replace("where it is", "where the position is");
}

/**
 * The message for an Auto close issue: where the price has to be. A limit ticket is checked against its limit price,
 * so the message names that price instead of the current one.
 */
export function autoCloseMessage(issue: TicketIssue, basis: AutoCloseBasis, isLimit = false): string | undefined {
  const long = basis.direction === "long";
  const reference = `${isLimit ? "the limit price" : "the current price"}, ${price(basis.referencePrice)}`;
  switch (issue.type) {
    case "stopLossBeyondLiquidation": {
      return `Set it ${long ? "above" : "below"} ${liquidationPrice(issue.liquidationPrice, basis.direction)}, where it is liquidated.`;
    }
    case "stopLossWrongSide":
      return `Set it ${long ? "below" : "above"} ${reference}.`;
    case "takeProfitWrongSide":
      return `Set it ${long ? "above" : "below"} ${reference}.`;
    default:
      return undefined;
  }
}
