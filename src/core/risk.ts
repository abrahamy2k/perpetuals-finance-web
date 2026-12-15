import type { Decimal } from "./decimal";
import { exact } from "./decimal";

export type RiskLevel = "safe" | "caution" | "danger";

export const RISK_LEVELS: readonly RiskLevel[] = ["safe", "caution", "danger"];

/** The two ways the product can read how close a position is to liquidation. */
export interface RiskReading {
  /** Gap between the mark price and the liquidation price, as a fraction of the mark price. */
  readonly distanceToLiquidation: Decimal;
  /** Share of the loss allowance not yet used, as a fraction. 1 while in profit. */
  readonly bufferLeft: Decimal;
}

export type RiskMeasure = keyof RiskReading;

/**
 * Which reading decides the risk level, and where the levels change.
 * The measure and its thresholds are a product decision still under review,
 * so they are injected rather than fixed. A reading above `cautionAtOrBelow`
 * is safe, a reading below `dangerBelow` is danger, anything between is caution.
 */
export interface RiskPolicy {
  readonly measure: RiskMeasure;
  readonly cautionAtOrBelow: Decimal;
  readonly dangerBelow: Decimal;
}

export function riskPolicy(measure: RiskMeasure, cautionAtOrBelow: Decimal, dangerBelow: Decimal): RiskPolicy {
  if (dangerBelow.greaterThan(cautionAtOrBelow)) {
    throw new Error("The danger threshold cannot sit above the caution threshold");
  }
  return { measure, cautionAtOrBelow, dangerBelow };
}

/** Distance to liquidation: caution at 10 percent, danger under 3 percent (direction.md). */
export const DISTANCE_POLICY = riskPolicy("distanceToLiquidation", exact("0.10"), exact("0.03"));

/** Buffer left: caution at 50 percent, danger under 20 percent (flows.md). */
export const BUFFER_POLICY = riskPolicy("bufferLeft", exact("0.50"), exact("0.20"));

export function riskLevel(policy: RiskPolicy, reading: RiskReading): RiskLevel {
  const value = reading[policy.measure];
  if (value.lessThan(policy.dangerBelow)) return "danger";
  if (value.lessThanOrEqualTo(policy.cautionAtOrBelow)) return "caution";
  return "safe";
}

/** Items ordered so the one that needs attention first comes first. Stable for equal readings. */
export function sortedByRisk<T extends { readonly risk: RiskReading }>(items: readonly T[], policy: RiskPolicy): T[] {
  return items.toSorted((a, b) => a.risk[policy.measure].comparedTo(b.risk[policy.measure]));
}
