import { Decimal, ONE, ZERO, whole } from "./decimal";
import type { Direction } from "./types";

/**
 * The formulas behind every figure on screen. Isolated margin, linear contracts.
 * Ratios are fractions everywhere: 0.195 means 19.5 percent. Results are exact;
 * rounding belongs to formatting. Mirrors `TradingMath` in the Swift core.
 */

/** Position size in dollars: margin times leverage. */
export function size(margin: Decimal, leverage: number): Decimal {
  return margin.times(whole(leverage));
}

/** Quantity of the underlying asset: size divided by price. */
export function quantity(positionSize: Decimal, price: Decimal): Decimal {
  if (price.lessThanOrEqualTo(0)) return ZERO;
  return positionSize.dividedBy(price);
}

/**
 * Adverse price move, as a fraction of the entry price, that liquidates a new position.
 * At 25X with a 0.5 percent maintenance margin this is 3.5 percent.
 */
export function moveToLiquidation(leverage: number, maintenanceMarginRate: Decimal): Decimal {
  if (leverage <= 0) return ZERO;
  return ONE.dividedBy(whole(leverage)).minus(maintenanceMarginRate);
}

/**
 * Price at which the position is closed and its margin lost.
 * Long: `entry × (1 − 1/leverage + mmr)`. Short: `entry × (1 + 1/leverage − mmr)`.
 * Fees are left out of the liquidation price.
 */
export function liquidationPrice(
  direction: Direction,
  entryPrice: Decimal,
  leverage: number,
  maintenanceMarginRate: Decimal,
): Decimal {
  const move = moveToLiquidation(leverage, maintenanceMarginRate);
  return direction === "long" ? entryPrice.times(ONE.minus(move)) : entryPrice.times(ONE.plus(move));
}

export function unrealisedPnL(
  direction: Direction,
  units: Decimal,
  entryPrice: Decimal,
  markPrice: Decimal,
): Decimal {
  return direction === "long"
    ? units.times(markPrice.minus(entryPrice))
    : units.times(entryPrice.minus(markPrice));
}

/** PnL divided by margin. */
export function returnOnMargin(pnl: Decimal, margin: Decimal): Decimal {
  if (margin.lessThanOrEqualTo(0)) return ZERO;
  return pnl.dividedBy(margin);
}

/**
 * Price at which a position reaches a given return on margin.
 * A take profit of plus 50 percent is `0.5`; a stop loss of minus 25 percent is `-0.25`.
 */
export function priceForReturnOnMargin(
  target: Decimal,
  direction: Direction,
  entryPrice: Decimal,
  leverage: number,
): Decimal {
  if (leverage <= 0) return entryPrice;
  const move = target.dividedBy(whole(leverage));
  return direction === "long" ? entryPrice.times(ONE.plus(move)) : entryPrice.times(ONE.minus(move));
}

/** Return on margin when the price reaches `price`. Inverse of `priceForReturnOnMargin`. */
export function returnOnMarginAtPrice(
  price: Decimal,
  direction: Direction,
  entryPrice: Decimal,
  leverage: number,
): Decimal {
  if (entryPrice.lessThanOrEqualTo(0)) return ZERO;
  const move = price.dividedBy(entryPrice).minus(ONE);
  const result = move.times(whole(leverage));
  return direction === "long" ? result : result.negated();
}

/** Largest share of the margin that can be lost before liquidation: `1 − mmr × leverage`. */
export function largestLossShare(leverage: number, maintenanceMarginRate: Decimal): Decimal {
  return ONE.minus(maintenanceMarginRate.times(whole(leverage)));
}

/** Share of the loss allowance not yet used. 1 while the position is in profit, never below 0. */
export function bufferLeft(
  pnl: Decimal,
  margin: Decimal,
  leverage: number,
  maintenanceMarginRate: Decimal,
): Decimal {
  if (pnl.greaterThanOrEqualTo(0)) return ONE;
  const allowance = largestLossShare(leverage, maintenanceMarginRate).times(margin);
  if (allowance.lessThanOrEqualTo(0)) return ZERO;
  return Decimal.max(ZERO, ONE.minus(pnl.negated().dividedBy(allowance)));
}

/** Gap between the mark price and the liquidation price, as a fraction of the mark price. */
export function distanceToLiquidation(markPrice: Decimal, liquidation: Decimal): Decimal {
  if (markPrice.lessThanOrEqualTo(0)) return ZERO;
  return markPrice.minus(liquidation).abs().dividedBy(markPrice);
}

/** Fee on a trade of the given size. */
export function fee(positionSize: Decimal, rate: Decimal): Decimal {
  return positionSize.times(rate);
}

/**
 * Funding for one hour, seen from the position: negative when the position pays.
 * Longs pay when the rate is positive, shorts pay when it is negative.
 */
export function fundingPerHour(direction: Direction, positionSize: Decimal, ratePerHour: Decimal): Decimal {
  const amount = positionSize.times(ratePerHour);
  return direction === "long" ? amount.negated() : amount;
}

/**
 * Result of a closed trade after the opening and closing fees.
 * The closing fee is charged on the size at the exit price.
 */
export function realisedPnL(
  direction: Direction,
  margin: Decimal,
  leverage: number,
  entryPrice: Decimal,
  exitPrice: Decimal,
  feeRate: Decimal,
): Decimal {
  const openSize = size(margin, leverage);
  const units = quantity(openSize, entryPrice);
  const gross = unrealisedPnL(direction, units, entryPrice, exitPrice);
  const fees = fee(openSize, feeRate).plus(fee(units.times(exitPrice), feeRate));
  return gross.minus(fees);
}
