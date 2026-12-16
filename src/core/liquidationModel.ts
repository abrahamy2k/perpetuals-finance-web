import type { Decimal } from "./decimal";
import * as TradingMath from "./math";
import type { Direction, TradingRules } from "./types";
import { pricedTiers, venueLiquidation, venueMoveToLiquidation } from "./venueMargin";

/**
 * One entry point for the liquidation price under the rules in force: the demo rule on entry
 * notional (flows.md §7), or the venue's isolated rule with its tiers in live mode.
 */

export interface LiquidationResult {
  readonly price: Decimal;
  /** What the position can lose before liquidation, in dollars. */
  readonly largestLoss: Decimal;
}

export function liquidation(
  rules: TradingRules,
  direction: Direction,
  entryPrice: Decimal,
  margin: Decimal,
  positionSize: Decimal,
): LiquidationResult {
  const model = rules.liquidation;
  if (model === undefined || model.kind === "entryNotional") {
    return {
      price: TradingMath.liquidationPrice(direction, entryPrice, margin, positionSize, rules.maintenanceMarginRate),
      largestLoss: TradingMath.largestLoss(margin, positionSize, rules.maintenanceMarginRate),
    };
  }
  const venue = venueLiquidation(direction, entryPrice, margin, positionSize, pricedTiers(model.tiers));
  return { price: venue.price, largestLoss: margin.minus(venue.maintenanceMargin) };
}

/** Adverse move that liquidates a new position at this leverage, for the remembered leverage rule. */
export function moveToLiquidation(rules: TradingRules, leverage: number): Decimal {
  const model = rules.liquidation;
  if (model === undefined || model.kind === "entryNotional") {
    return TradingMath.moveToLiquidation(leverage, rules.maintenanceMarginRate);
  }
  return venueMoveToLiquidation(leverage, pricedTiers(model.tiers));
}
