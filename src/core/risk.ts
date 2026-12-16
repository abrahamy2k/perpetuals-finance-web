import type { Decimal } from "./decimal";
import { ONE, exact } from "./decimal";

/**
 * The risk rule (flows.md §3): one rule, used on every screen.
 *
 * The state is the worse of two readings, on unrounded values. The buffer reading:
 * above 50% Safe, 20 to 50% Caution, below 20% Danger. The distance floor: under 5%
 * at least Caution, under 2% Danger. A position is never Safe while less than 5% of
 * price separates the mark from liquidation. Mirrors `RiskRule` in the Swift core.
 */

export type RiskState = "safe" | "caution" | "danger";

export const RISK_STATES: readonly RiskState[] = ["safe", "caution", "danger"];

/** Which reading set a non Safe state, for its reason line. */
export type RiskReason = "distanceUnder5" | "distanceUnder2" | "bufferUnder50" | "bufferUnder20";

export interface RiskReading {
  /** Gap between the mark and the liquidation price, as a fraction of the mark. */
  readonly distanceToLiquidation: Decimal;
  /** Share of the loss allowance not yet used, as a fraction. 1 while in profit. */
  readonly bufferLeft: Decimal;
}

/** Thresholds of the rule. Not validated with people yet, so they are injected. */
export interface RiskRule {
  /** Buffer above this is Safe. */
  readonly bufferSafeAbove: Decimal;
  /** Buffer below this is Danger. */
  readonly bufferDangerBelow: Decimal;
  /** Distance below this is at least Caution. */
  readonly distanceCautionBelow: Decimal;
  /** Distance below this is Danger. */
  readonly distanceDangerBelow: Decimal;
  /** Extra buffer a price driven return to a better state needs. */
  readonly bufferBand: Decimal;
  /** Extra distance a price driven return to a better state needs. */
  readonly distanceBand: Decimal;
}

export const RISK_RULE: RiskRule = {
  bufferSafeAbove: exact("0.50"),
  bufferDangerBelow: exact("0.20"),
  distanceCautionBelow: exact("0.05"),
  distanceDangerBelow: exact("0.02"),
  bufferBand: exact("0.05"),
  distanceBand: exact("0.005"),
};

export interface RiskAssessment {
  readonly state: RiskState;
  /** `undefined` when Safe. A tie between the readings goes to the distance floor. */
  readonly reason: RiskReason | undefined;
  readonly byBuffer: RiskState;
  readonly byDistance: RiskState;
}

export function stateByBuffer(buffer: Decimal, rule: RiskRule = RISK_RULE): RiskState {
  if (buffer.greaterThan(rule.bufferSafeAbove)) return "safe";
  return buffer.greaterThanOrEqualTo(rule.bufferDangerBelow) ? "caution" : "danger";
}

export function stateByDistance(distance: Decimal, rule: RiskRule = RISK_RULE): RiskState {
  if (distance.lessThan(rule.distanceDangerBelow)) return "danger";
  return distance.lessThan(rule.distanceCautionBelow) ? "caution" : "safe";
}

/** The state read fresh, with no memory of the previous one. */
export function assessRisk(reading: RiskReading, rule: RiskRule = RISK_RULE): RiskAssessment {
  const byBuffer = stateByBuffer(reading.bufferLeft, rule);
  const byDistance = stateByDistance(reading.distanceToLiquidation, rule);
  const state = worse(byBuffer, byDistance);
  let reason: RiskReason | undefined;
  if (state === "caution") reason = byDistance === state ? "distanceUnder5" : "bufferUnder50";
  if (state === "danger") reason = byDistance === state ? "distanceUnder2" : "bufferUnder20";
  return { state, reason, byBuffer, byDistance };
}

/**
 * The state after a price driven update. A worse state is entered the moment a
 * threshold is crossed; a better one only when it holds with the band: Caution
 * from Danger needs buffer ≥ 25% and distance ≥ 2.5%, Safe needs buffer > 55%
 * and distance ≥ 5.5%. With no previous state, or after a user action (adding
 * margin, closing part), pass `undefined` to read fresh.
 */
export function nextRiskState(
  previous: RiskState | undefined,
  reading: RiskReading,
  rule: RiskRule = RISK_RULE,
): RiskState {
  const fresh = assessRisk(reading, rule).state;
  if (previous === undefined || rank(fresh) >= rank(previous)) return fresh;

  const buffer = reading.bufferLeft;
  const distance = reading.distanceToLiquidation;
  const clearsSafe =
    buffer.greaterThan(rule.bufferSafeAbove.plus(rule.bufferBand)) &&
    distance.greaterThanOrEqualTo(rule.distanceCautionBelow.plus(rule.distanceBand));
  if (previous === "caution") return clearsSafe ? "safe" : "caution";

  const clearsCaution =
    buffer.greaterThanOrEqualTo(rule.bufferDangerBelow.plus(rule.bufferBand)) &&
    distance.greaterThanOrEqualTo(rule.distanceDangerBelow.plus(rule.distanceBand));
  if (!clearsCaution) return "danger";
  return clearsSafe ? "safe" : "caution";
}

export interface RiskTransition {
  readonly from: RiskState;
  readonly to: RiskState;
  /** A worse state fires its haptic, announcement and alert once; a better one its recovery phrase. */
  readonly kind: "worse" | "better";
}

/** The change between two states, or `undefined` when there is none to announce. */
export function riskTransition(previous: RiskState | undefined, next: RiskState): RiskTransition | undefined {
  if (previous === undefined || previous === next) return undefined;
  return { from: previous, to: next, kind: rank(next) > rank(previous) ? "worse" : "better" };
}

/** Meter domain: 0 to 20% of mark price, linear, measured from the line. */
export const METER_DOMAIN = exact("0.20");

export interface MeterPosition {
  /** Position on the track from the line, 0 to 1. */
  readonly fraction: Decimal;
  /** True beyond the domain: the marker pins to the far end and the figure carries the true value. */
  readonly pinned: boolean;
}

export function meterPosition(gap: Decimal): MeterPosition {
  const pinned = gap.greaterThanOrEqualTo(METER_DOMAIN);
  return { fraction: pinned ? ONE : gap.dividedBy(METER_DOMAIN), pinned };
}

/** Riskiest first: state, then distance. Stable for equal readings. */
export function sortedByRisk<T extends { readonly risk: RiskReading }>(
  items: readonly T[],
  rule: RiskRule = RISK_RULE,
): T[] {
  return items.toSorted((a, b) => {
    const byState = rank(assessRisk(b.risk, rule).state) - rank(assessRisk(a.risk, rule).state);
    return byState !== 0 ? byState : a.risk.distanceToLiquidation.comparedTo(b.risk.distanceToLiquidation);
  });
}

function rank(state: RiskState): number {
  return RISK_STATES.indexOf(state);
}

function worse(a: RiskState, b: RiskState): RiskState {
  return rank(a) >= rank(b) ? a : b;
}
