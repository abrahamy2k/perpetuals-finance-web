import { Decimal, ONE, ZERO, settled, whole } from "./decimal";
import type { Direction } from "./types";

/**
 * The formulas behind every figure on screen. Isolated margin,
 * linear contracts, maintenance margin on the entry notional. Ratios are fractions
 * everywhere: 0.195 means 19.5 percent. Results are exact; rounding belongs to
 * formatting. Mirrors `TradingMath` in the Swift core.
 */

/** Position size in dollars: `S = M × L`. */
export function size(margin: Decimal, leverage: number): Decimal {
  return margin.times(whole(leverage));
}

/** Margin when the size was typed last: `M = S ÷ L`, rounded up to the cent, since margin is money that moves. */
export function marginForSize(positionSize: Decimal, leverage: number): Decimal {
  if (leverage <= 0) return ZERO;
  return settled(positionSize.dividedBy(whole(leverage))).toDecimalPlaces(2, Decimal.ROUND_CEIL);
}

/** Quantity of the underlying asset: `Q = S ÷ P`. */
export function quantity(positionSize: Decimal, price: Decimal): Decimal {
  if (price.lessThanOrEqualTo(0)) return ZERO;
  return positionSize.dividedBy(price);
}

/**
 * Price at which the position closes and its margin is lost. Fees are left out.
 * Long: `P × (1 − M/S + mmr)`. Short: `P × (1 + M/S − mmr)`.
 * Margin and size are separate inputs because adding margin moves the line and leaves the size.
 */
export function liquidationPrice(
  direction: Direction,
  entryPrice: Decimal,
  margin: Decimal,
  positionSize: Decimal,
  maintenanceMarginRate: Decimal,
): Decimal {
  if (positionSize.lessThanOrEqualTo(0)) return ZERO;
  const move = margin.dividedBy(positionSize).minus(maintenanceMarginRate);
  return settled(direction === "long" ? entryPrice.times(ONE.minus(move)) : entryPrice.times(ONE.plus(move)));
}

/** Adverse move, as a fraction of the entry price, that liquidates a new position: `1/L − mmr`. */
export function moveToLiquidation(leverage: number, maintenanceMarginRate: Decimal): Decimal {
  if (leverage <= 0) return ZERO;
  return settled(ONE.dividedBy(whole(leverage)).minus(maintenanceMarginRate));
}

export function unrealisedPnL(direction: Direction, units: Decimal, entryPrice: Decimal, markPrice: Decimal): Decimal {
  return direction === "long" ? units.times(markPrice.minus(entryPrice)) : units.times(entryPrice.minus(markPrice));
}

/**
 * Unrealised PnL from the size: `S × (K − P) ÷ P` for a long, `S × (P − K) ÷ P` for a short.
 * Equal to `Q × (K − P)`, but multiplying before dividing keeps exact results exact:
 * SOL from 182.40 to 153.90 loses exactly $54.6875, a return of exactly −78.125%.
 */
export function unrealisedPnLForSize(
  direction: Direction,
  positionSize: Decimal,
  entryPrice: Decimal,
  markPrice: Decimal,
): Decimal {
  if (entryPrice.lessThanOrEqualTo(0)) return ZERO;
  const move = direction === "long" ? markPrice.minus(entryPrice) : entryPrice.minus(markPrice);
  return positionSize.times(move).dividedBy(entryPrice);
}

/** PnL divided by margin. */
export function returnOnMargin(pnl: Decimal, margin: Decimal): Decimal {
  if (margin.lessThanOrEqualTo(0)) return ZERO;
  return pnl.dividedBy(margin);
}

/**
 * Price at which a position reaches a return on margin: long `P × (1 + r/L)`, short `P × (1 − r/L)`.
 * A take profit of plus 50 percent is `0.5`; a stop loss of minus 25 percent is `-0.25`.
 */
export function priceForReturnOnMargin(target: Decimal, direction: Direction, entryPrice: Decimal, leverage: number): Decimal {
  if (leverage <= 0) return entryPrice;
  const move = target.dividedBy(whole(leverage));
  return direction === "long" ? entryPrice.times(ONE.plus(move)) : entryPrice.times(ONE.minus(move));
}

/** Return on margin when the price reaches `price`. Inverse of `priceForReturnOnMargin`. */
export function returnOnMarginAtPrice(price: Decimal, direction: Direction, entryPrice: Decimal, leverage: number): Decimal {
  if (entryPrice.lessThanOrEqualTo(0)) return ZERO;
  const result = price.dividedBy(entryPrice).minus(ONE).times(whole(leverage));
  return direction === "long" ? result : result.negated();
}

/**
 * The same two rules on the margin in the position now: after Add margin the size
 * stays and the margin grows, so a return is measured on `M` and the price is `P × (1 ± r × M/S)`.
 * At open `M/S` is `1/L`, so these agree with the two above.
 */
export function priceForReturnOnMarginNow(target: Decimal, direction: Direction, entryPrice: Decimal, margin: Decimal, positionSize: Decimal): Decimal {
  if (positionSize.lessThanOrEqualTo(0)) return entryPrice;
  const move = target.times(margin).dividedBy(positionSize);
  return direction === "long" ? entryPrice.times(ONE.plus(move)) : entryPrice.times(ONE.minus(move));
}

/** Return on the margin now at `price`: PnL at that price over `M`. Inverse of `priceForReturnOnMarginNow`. */
export function returnOnMarginNowAtPrice(price: Decimal, direction: Direction, entryPrice: Decimal, margin: Decimal, positionSize: Decimal): Decimal {
  if (entryPrice.lessThanOrEqualTo(0) || margin.lessThanOrEqualTo(0)) return ZERO;
  const result = price.dividedBy(entryPrice).minus(ONE).times(positionSize).dividedBy(margin);
  return direction === "long" ? result : result.negated();
}

/** Largest loss before liquidation: `M − mmr × S`. */
export function largestLoss(margin: Decimal, positionSize: Decimal, maintenanceMarginRate: Decimal): Decimal {
  return margin.minus(maintenanceMarginRate.times(positionSize));
}

/** True while the mark is at or beyond the entry on the profitable side. */
export function isInProfit(direction: Direction, entryPrice: Decimal, markPrice: Decimal): boolean {
  return direction === "long" ? markPrice.greaterThanOrEqualTo(entryPrice) : markPrice.lessThanOrEqualTo(entryPrice);
}

/** True once the mark reaches or crosses the liquidation price. */
export function isLiquidated(direction: Direction, markPrice: Decimal, liquidation: Decimal): boolean {
  return direction === "long" ? markPrice.lessThanOrEqualTo(liquidation) : markPrice.greaterThanOrEqualTo(liquidation);
}

/**
 * Gap between the mark and the liquidation price, as a fraction of the mark: `|K − Liq| ÷ K`.
 * Zero at or beyond the line, so a liquidated position never reads as far from it.
 */
export function distanceToLiquidation(direction: Direction, markPrice: Decimal, liquidation: Decimal): Decimal {
  if (markPrice.lessThanOrEqualTo(0) || isLiquidated(direction, markPrice, liquidation)) return ZERO;
  return settled(markPrice.minus(liquidation).abs().dividedBy(markPrice));
}

/**
 * Share of the loss allowance not yet used: `|K − Liq| ÷ |P − Liq|`, capped at 1 while in profit,
 * zero at or beyond the line.
 */
export function bufferLeft(direction: Direction, entryPrice: Decimal, markPrice: Decimal, liquidation: Decimal): Decimal {
  if (isInProfit(direction, entryPrice, markPrice)) return ONE;
  const allowance = entryPrice.minus(liquidation).abs();
  if (allowance.isZero() || isLiquidated(direction, markPrice, liquidation)) return ZERO;
  return Decimal.min(ONE, settled(markPrice.minus(liquidation).abs().dividedBy(allowance)));
}

/** Fee on a fill: `f × notional`. The notional is the size on open, quantity times exit price on close. */
export function fee(notional: Decimal, rate: Decimal): Decimal {
  return notional.times(rate);
}

/**
 * Funding for one hour, seen from the position: negative when the position pays.
 * Longs pay when the rate is positive, shorts pay when it is negative.
 */
export function fundingPerHour(direction: Direction, positionSize: Decimal, ratePerHour: Decimal): Decimal {
  const amount = positionSize.times(ratePerHour);
  return direction === "long" ? amount.negated() : amount;
}

/** Result of a closed trade after both fees: the size on open, quantity times exit price on close. */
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
  return gross.minus(fee(openSize, feeRate)).minus(fee(units.times(exitPrice), feeRate));
}

/** Leverage once margin has been added: `S ÷ M'`. */
export function effectiveLeverage(positionSize: Decimal, margin: Decimal): Decimal {
  if (margin.lessThanOrEqualTo(0)) return ZERO;
  return positionSize.dividedBy(margin);
}

/** Relative move between the price a review opened with and the current one. */
export function priceMove(reviewedPrice: Decimal, currentPrice: Decimal): Decimal {
  if (reviewedPrice.lessThanOrEqualTo(0)) return ZERO;
  return settled(currentPrice.minus(reviewedPrice).abs().dividedBy(reviewedPrice));
}

/** Worst fill an order accepts, from the accepted price: above it for a long, below for a short. */
export function slippageLimit(direction: Direction, acceptedPrice: Decimal, tolerance: Decimal): Decimal {
  return direction === "long" ? acceptedPrice.times(ONE.plus(tolerance)) : acceptedPrice.times(ONE.minus(tolerance));
}
