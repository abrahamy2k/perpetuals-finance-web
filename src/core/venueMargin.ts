import type { Decimal } from "./decimal";
import { ONE, ZERO, whole } from "./decimal";
import type { Direction, MarginTier } from "./types";

/**
 * The venue's maintenance rule for isolated margin (Hyperliquid docs: margining, margin tiers,
 * liquidations). flows.md §7 Live mode and live-data.md §6.
 *
 * Rate of tier n: half the initial margin at that tier's maximum leverage, `1 ÷ (2 × maxLeverage)`.
 * Maintenance margin at a position value v: `v × rate − deduction`, where tier 0 has no deduction
 * and each next tier adds `lowerBound × (rate − previous rate)`, so the margin is continuous in v.
 * The tier is the one whose range holds the position value at the liquidation price.
 */

export interface PricedTier {
  readonly lowerBound: Decimal;
  readonly maxLeverage: number;
  readonly rate: Decimal;
  readonly deduction: Decimal;
}

export function maintenanceRate(maxLeverage: number): Decimal {
  if (!Number.isInteger(maxLeverage) || maxLeverage < 1) throw new Error(`Not a leverage: ${maxLeverage}`);
  return ONE.dividedBy(whole(2 * maxLeverage));
}

/** Tiers sorted by lower bound, with rate and deduction. The first tier must start at 0. */
export function pricedTiers(tiers: readonly MarginTier[]): PricedTier[] {
  if (tiers.length === 0) throw new Error("A market needs at least one margin tier");
  const sorted = tiers.toSorted((a, b) => a.lowerBound.comparedTo(b.lowerBound));
  if (!sorted[0]?.lowerBound.isZero()) throw new Error("The first margin tier must start at 0");
  const priced: PricedTier[] = [];
  for (const tier of sorted) {
    const rate = maintenanceRate(tier.maxLeverage);
    const previous = priced.at(-1);
    const deduction =
      previous === undefined ? ZERO : previous.deduction.plus(tier.lowerBound.times(rate.minus(previous.rate)));
    priced.push({ lowerBound: tier.lowerBound, maxLeverage: tier.maxLeverage, rate, deduction });
  }
  return priced;
}

/** The tier whose range holds a position value. */
export function tierAt(tiers: readonly PricedTier[], positionValue: Decimal): PricedTier {
  let found = tiers[0];
  for (const tier of tiers) if (positionValue.greaterThanOrEqualTo(tier.lowerBound)) found = tier;
  if (found === undefined) throw new Error("A market needs at least one margin tier");
  return found;
}

/** Maintenance margin at a position value, in dollars. */
export function maintenanceMargin(tiers: readonly PricedTier[], positionValue: Decimal): Decimal {
  const tier = tierAt(tiers, positionValue);
  return positionValue.times(tier.rate).minus(tier.deduction);
}

export interface VenueLiquidation {
  /** Liquidation price. Zero when no price above zero liquidates (a long at 1X). */
  readonly price: Decimal;
  /** Tier that applies at the liquidation price. */
  readonly tier: PricedTier;
  /** Maintenance margin at the liquidation price: equity left when the position is closed there. */
  readonly maintenanceMargin: Decimal;
}

/**
 * Isolated liquidation price under the venue's rule, solving
 * `margin + side × Q × (liq − P) = Q × liq × rate − deduction` in the matching tier:
 * long `P × (1 − (M + d)/S) ÷ (1 − r)`, short `P × (1 + (M + d)/S) ÷ (1 + r)`.
 * The maintenance margin is continuous and grows slower than equity, so exactly one tier fits;
 * at a tier boundary both sides give the same price.
 */
export function venueLiquidation(
  direction: Direction,
  entryPrice: Decimal,
  margin: Decimal,
  positionSize: Decimal,
  tiers: readonly PricedTier[],
): VenueLiquidation {
  const first = tiers[0];
  if (first === undefined) throw new Error("A market needs at least one margin tier");
  if (positionSize.lessThanOrEqualTo(0) || entryPrice.lessThanOrEqualTo(0)) {
    return { price: ZERO, tier: first, maintenanceMargin: ZERO };
  }
  const quantity = positionSize.dividedBy(entryPrice);
  for (let index = 0; index < tiers.length; index += 1) {
    const tier = tiers[index] as PricedTier;
    const next = tiers[index + 1];
    const share = margin.plus(tier.deduction).dividedBy(positionSize);
    const raw =
      direction === "long"
        ? entryPrice.times(ONE.minus(share)).dividedBy(ONE.minus(tier.rate))
        : entryPrice.times(ONE.plus(share)).dividedBy(ONE.plus(tier.rate));
    const price = raw.greaterThan(0) ? raw : ZERO;
    const value = quantity.times(price);
    const fits = value.greaterThanOrEqualTo(tier.lowerBound) && (next === undefined || value.lessThan(next.lowerBound));
    if (fits || (index === 0 && price.isZero())) {
      return { price, tier, maintenanceMargin: price.isZero() ? ZERO : maintenanceMargin(tiers, value) };
    }
  }
  throw new Error("No margin tier fits the liquidation price");
}

/**
 * Adverse move that liquidates a new position at the lowest tier, as a fraction of the entry price.
 * A long moves `(1/L − r) ÷ (1 − r)` and a short `(1/L − r) ÷ (1 + r)`; with no direction known
 * (the remembered leverage), the smaller one, so the reading is never safer than either side.
 */
export function venueMoveToLiquidation(leverage: number, tiers: readonly PricedTier[]): Decimal {
  const first = tiers[0];
  if (first === undefined || leverage <= 0) return ZERO;
  const move = ONE.dividedBy(whole(leverage)).minus(first.rate);
  return move.lessThanOrEqualTo(0) ? ZERO : move.dividedBy(ONE.plus(first.rate));
}
