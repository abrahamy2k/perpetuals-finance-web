import { Decimal, ONE, ZERO, cents, exact } from "./decimal";
import { liquidation } from "./liquidationModel";
import * as TradingMath from "./math";
import type { RiskAssessment, RiskReading } from "./risk";
import { assessRisk } from "./risk";
import type { Position, TradingRules } from "./types";

/** A position valued at one mark price. Values are exact; rounding happens at display. */
export interface PositionSnapshot {
  readonly position: Position;
  readonly markPrice: Decimal;
  readonly quantity: Decimal;
  readonly liquidationPrice: Decimal;
  readonly unrealisedPnL: Decimal;
  /** Unrealised PnL divided by margin, as a fraction. */
  readonly returnOnMargin: Decimal;
  readonly risk: RiskReading;
  /** The state read fresh. Price driven updates go through `nextRiskState` for the band. */
  readonly assessment: RiskAssessment;
  readonly isLiquidated: boolean;
  /** `size ÷ margin`: the leverage at open until margin is added. */
  readonly effectiveLeverage: Decimal;
  /** What the position can lose before liquidation: `M − mmr × S` under the demo rule. */
  readonly largestLoss: Decimal;
  /** Gap between entry and liquidation as a fraction of the mark: the entry tick on the full meter. */
  readonly entryGap: Decimal;
}

export function liquidationPriceOf(position: Position, rules: TradingRules): Decimal {
  return liquidation(rules, position.direction, position.entryPrice, position.margin, position.size).price;
}

export function snapshot(position: Position, markPrice: Decimal, rules: TradingRules): PositionSnapshot {
  const { direction, entryPrice, margin, size } = position;
  const quantity = TradingMath.quantity(size, entryPrice);
  const line = liquidation(rules, direction, entryPrice, margin, size);
  const liquidationPrice = line.price;
  const pnl = TradingMath.unrealisedPnLForSize(direction, size, entryPrice, markPrice);
  const risk: RiskReading = {
    distanceToLiquidation: TradingMath.distanceToLiquidation(direction, markPrice, liquidationPrice),
    bufferLeft: TradingMath.bufferLeft(direction, entryPrice, markPrice, liquidationPrice),
  };
  return {
    position,
    markPrice,
    quantity,
    liquidationPrice,
    unrealisedPnL: pnl,
    returnOnMargin: TradingMath.returnOnMargin(pnl, margin),
    risk,
    assessment: assessRisk(risk),
    isLiquidated: TradingMath.isLiquidated(direction, markPrice, liquidationPrice),
    effectiveLeverage: TradingMath.effectiveLeverage(size, margin),
    largestLoss: line.largestLoss,
    entryGap: markPrice.greaterThan(0) ? entryPrice.minus(liquidationPrice).abs().dividedBy(markPrice) : ZERO,
  };
}

export interface AccountSummary {
  readonly available: Decimal;
  readonly marginInPositions: Decimal;
  readonly unrealisedPnL: Decimal;
  readonly equity: Decimal;
}

/**
 * Totals add the displayed row values: each position's PnL is settled to the cent
 * before it is added, so the column always adds up (flows.md §7).
 */
export function accountSummary(available: Decimal, snapshots: readonly PositionSnapshot[]): AccountSummary {
  let margin = ZERO;
  let pnl = ZERO;
  for (const item of snapshots) {
    margin = margin.plus(item.position.margin);
    pnl = pnl.plus(cents(item.unrealisedPnL));
  }
  return { available, marginInPositions: margin, unrealisedPnL: pnl, equity: available.plus(margin).plus(pnl) };
}

/** Shares the close sheet offers (flows.md §5 G). */
export const CLOSE_SHARES: readonly Decimal[] = [exact("0.25"), exact("0.5"), exact("0.75"), ONE];

/** Estimate of closing a share of a position at the current mark. Values are exact. */
export interface CloseEstimate {
  readonly share: Decimal;
  /** `c × PnL`, before the closing fee. */
  readonly grossPnL: Decimal;
  /** `f × c × Q × K`: the fee on the closed quantity at the exit price. */
  readonly fee: Decimal;
  readonly netPnL: Decimal;
  /** The closed share of the margin plus the net result. */
  readonly returnedToAvailable: Decimal;
  /** Margin, size and quantity scale by `1 − c`; liquidation, distance and state do not change. */
  readonly remaining: { readonly margin: Decimal; readonly size: Decimal; readonly quantity: Decimal };
  readonly liquidationPrice: Decimal;
}

export function closeEstimate(snapshot: PositionSnapshot, share: Decimal, rules: TradingRules): CloseEstimate {
  const c = Decimal.min(ONE, Decimal.max(ZERO, share));
  const { margin, size } = snapshot.position;
  const grossPnL = snapshot.unrealisedPnL.times(c);
  const fee = TradingMath.fee(snapshot.quantity.times(c).times(snapshot.markPrice), rules.feeRate);
  const netPnL = grossPnL.minus(fee);
  const keep = ONE.minus(c);
  return {
    share: c,
    grossPnL,
    fee,
    netPnL,
    returnedToAvailable: margin.times(c).plus(netPnL),
    remaining: { margin: margin.times(keep), size: size.times(keep), quantity: snapshot.quantity.times(keep) },
    liquidationPrice: snapshot.liquidationPrice,
  };
}

/** A partial close must leave at least the minimum margin; closing everything is always allowed. */
export function canClose(margin: Decimal, share: Decimal, rules: TradingRules): boolean {
  return share.greaterThanOrEqualTo(1) || margin.times(ONE.minus(share)).greaterThanOrEqualTo(rules.minimumMargin);
}

export type AddMarginIssue =
  | { readonly type: "aboveAvailable"; readonly available: Decimal }
  /** The margin would exceed the size (effective leverage under 1X). Carries the most that can be added. */
  | { readonly type: "aboveSize"; readonly maximum: Decimal };

export type AddMarginState =
  | { readonly type: "empty" }
  | {
      readonly type: "valid" | "invalid";
      readonly issues: readonly AddMarginIssue[];
      readonly position: Position;
      readonly before: PositionSnapshot;
      /** Recomputed fresh: a user action does not go through the hysteresis band. */
      readonly after: PositionSnapshot;
    };

/** Adding margin: `M' = M + A`; size and quantity unchanged; the liquidation price moves away. */
export function addMargin(
  position: Position,
  amount: Decimal,
  available: Decimal,
  markPrice: Decimal,
  rules: TradingRules,
): AddMarginState {
  if (amount.lessThanOrEqualTo(0)) return { type: "empty" };
  const issues: AddMarginIssue[] = [];
  if (amount.greaterThan(available)) issues.push({ type: "aboveAvailable", available });
  const margin = position.margin.plus(amount);
  if (margin.greaterThan(position.size)) issues.push({ type: "aboveSize", maximum: position.size.minus(position.margin) });
  const updated: Position = { ...position, margin };
  return {
    type: issues.length === 0 ? "valid" : "invalid",
    issues,
    position: updated,
    before: snapshot(position, markPrice, rules),
    after: snapshot(updated, markPrice, rules),
  };
}
