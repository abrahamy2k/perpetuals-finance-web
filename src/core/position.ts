import { Decimal, ONE, ZERO, cents, exact, settled } from "./decimal";
import { liquidation } from "./liquidationModel";
import * as TradingMath from "./math";
import type { RiskAssessment, RiskReading, RiskRule } from "./risk";
import { RISK_RULE, assessRisk } from "./risk";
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
    entryGap: markPrice.greaterThan(0) ? settled(entryPrice.minus(liquidationPrice).abs().dividedBy(markPrice)) : ZERO,
  };
}

export interface AccountSummary {
  /** Margin held by resting limit orders: out of available, still part of equity. */
  readonly reservedForOrders: Decimal;
  /** What pending writes hold while their outcome is unknown: out of available, still part of equity. */
  readonly heldWhileChecking: Decimal;
  readonly available: Decimal;
  readonly marginInPositions: Decimal;
  readonly unrealisedPnL: Decimal;
  readonly equity: Decimal;
}

/**
 * Totals add the displayed row values: each position's PnL is settled to the cent
 * before it is added, so the column always adds up.
 */
export function accountSummary(
  available: Decimal,
  snapshots: readonly PositionSnapshot[],
  reservedForOrders: Decimal = ZERO,
  heldWhileChecking: Decimal = ZERO,
): AccountSummary {
  let margin = ZERO;
  let pnl = ZERO;
  for (const item of snapshots) {
    margin = margin.plus(item.position.margin);
    pnl = pnl.plus(cents(item.unrealisedPnL));
  }
  return {
    available,
    reservedForOrders,
    heldWhileChecking,
    marginInPositions: margin,
    unrealisedPnL: pnl,
    equity: available.plus(reservedForOrders).plus(heldWhileChecking).plus(margin).plus(pnl),
  };
}

const ONE_CENT = exact("0.01");

/** Shares the close sheet offers. */
export const CLOSE_SHARES: readonly Decimal[] = [exact("0.25"), exact("0.5"), exact("0.75"), ONE];

/** The margin that a share takes out: whole cents, half up, and one at least. */
function marginClosed(margin: Decimal, share: Decimal): Decimal {
  if (share.greaterThanOrEqualTo(ONE)) return margin;
  return share.lessThanOrEqualTo(0) ? ZERO : Decimal.max(ONE_CENT, cents(margin.times(share)));
}

/** Estimate of closing a share of a position at the current mark. */
export interface CloseEstimate {
  /** The share that the closed margin really is, in cents: size, result and fee are of this one. */
  readonly share: Decimal;
  /** `c × PnL`, before the closing fee. */
  readonly grossPnL: Decimal;
  /** `f × c × Q × K`: the fee on the closed quantity at the exit price. */
  readonly fee: Decimal;
  readonly netPnL: Decimal;
  /**
   * The one result after fees, the same on the sheet, the banner, the
   * history and the summary: gross minus this close's fee minus the closed share of the open fee, each in
   * cents. SOL 50% at $187.01: +$4.42 − $0.09 − $0.09 = +$4.24.
   */
  readonly resultAfterFees: Decimal;
  /** The fees inside that result: this close's fee plus the closed share of the open fee, in cents. */
  readonly feesInResult: Decimal;
  /** What goes back to available: the closed margin plus the gross result minus this close's fee, each in cents. */
  readonly returned: Decimal;
  /** Margin, size and quantity scale by `1 − c`; liquidation, distance and state do not change. */
  readonly remaining: { readonly margin: Decimal; readonly size: Decimal; readonly quantity: Decimal };
  readonly liquidationPrice: Decimal;
}

export function closeEstimate(snapshot: PositionSnapshot, share: Decimal, rules: TradingRules): CloseEstimate {
  const { margin, size } = snapshot.position;
  const closed = marginClosed(margin, share);
  const c = margin.isZero() ? ONE : closed.dividedBy(margin);
  const grossPnL = snapshot.unrealisedPnL.times(c);
  const fee = TradingMath.fee(snapshot.quantity.times(c).times(snapshot.markPrice), rules.feeRate);
  const netPnL = grossPnL.minus(fee);
  const openFeeShare = cents(size.times(c).times(rules.feeRate));
  const feesInResult = cents(fee).plus(openFeeShare);
  const resultAfterFees = cents(grossPnL).minus(feesInResult);
  const keep = ONE.minus(c);
  return {
    share: c,
    grossPnL,
    fee,
    netPnL,
    resultAfterFees,
    feesInResult,
    returned: closed.plus(cents(grossPnL)).minus(cents(fee)),
    remaining: { margin: margin.minus(closed), size: size.times(keep), quantity: snapshot.quantity.times(keep) },
    liquidationPrice: snapshot.liquidationPrice,
  };
}

/** A partial close must leave at least the minimum margin; closing everything is always allowed. */
export function canClose(margin: Decimal, share: Decimal, rules: TradingRules): boolean {
  return share.greaterThanOrEqualTo(1) || margin.minus(marginClosed(margin, share)).greaterThanOrEqualTo(rules.minimumMargin);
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

/** The Add margin chips: whole dollar amounts, each `undefined` when it does not apply. */
export interface AddMarginChips {
  /** Danger only: the smallest amount that leaves Danger through the band (b ≥ 25%, d ≥ 2.5%). */
  readonly leaveDanger: Decimal | undefined;
  /** Caution and Danger: the smallest amount that reaches Safe through the band (b > 55%, d ≥ 5.5%). */
  readonly reachSafe: Decimal | undefined;
}

/**
 * Smallest whole dollar amount whose fresh recompute (no band memory) clears the target, or
 * `undefined` when no amount within the size gets there (`M' ≤ S`). The readings only grow as margin
 * is added, so a binary search over whole dollars finds the smallest one.
 */
function smallestAmount(position: Position, markPrice: Decimal, rules: TradingRules, clears: (risk: RiskReading) => boolean): Decimal | undefined {
  const reaches = (amount: number) => clears(snapshot({ ...position, margin: position.margin.plus(amount) }, markPrice, rules).risk);
  let high = position.size.minus(position.margin).floor().toNumber();
  if (high < 1 || !reaches(high)) return undefined;
  let low = 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (reaches(middle)) high = middle;
    else low = middle + 1;
  }
  return new Decimal(low);
}

export function addMarginChips(position: Position, markPrice: Decimal, rules: TradingRules, rule: RiskRule = RISK_RULE): AddMarginChips {
  const { state } = snapshot(position, markPrice, rules).assessment;
  const leaveBuffer = rule.bufferDangerBelow.plus(rule.bufferBand);
  const leaveDistance = rule.distanceDangerBelow.plus(rule.distanceBand);
  const safeBuffer = rule.bufferSafeAbove.plus(rule.bufferBand);
  const safeDistance = rule.distanceCautionBelow.plus(rule.distanceBand);
  return {
    leaveDanger:
      state === "danger"
        ? smallestAmount(position, markPrice, rules, (r) => r.bufferLeft.greaterThanOrEqualTo(leaveBuffer) && r.distanceToLiquidation.greaterThanOrEqualTo(leaveDistance))
        : undefined,
    reachSafe:
      state === "safe"
        ? undefined
        : smallestAmount(position, markPrice, rules, (r) => r.bufferLeft.greaterThan(safeBuffer) && r.distanceToLiquidation.greaterThanOrEqualTo(safeDistance)),
  };
}

export type AddMarginChipKey = "reachSafe" | "leaveDanger";

/** A chip that was chosen, with the amount it stands for. */
export interface ChosenChip {
  readonly key: AddMarginChipKey;
  readonly amount: Decimal;
}

/**
 * The chips at a new price while one is chosen. The chosen one keeps its promise: its amount goes up when it no longer
 * gets there, and never down, so what the person took does not shrink or go away under them.
 */
export function followChips(now: AddMarginChips, chosen: ChosenChip | undefined): AddMarginChips {
  if (!chosen) return now;
  const wanted = now[chosen.key];
  return { ...now, [chosen.key]: wanted && wanted.greaterThan(chosen.amount) ? wanted : chosen.amount };
}

/** The chips as shown: Clear warning first, Leave Danger second; none is selected on open. */
export function addMarginChipOrder(chips: AddMarginChips): readonly { readonly key: AddMarginChipKey; readonly label: string; readonly amount: Decimal }[] {
  const list: { key: AddMarginChipKey; label: string; amount: Decimal }[] = [];
  if (chips.reachSafe) list.push({ key: "reachSafe", label: `Clear warning $${chips.reachSafe.toFixed(0)}`, amount: chips.reachSafe });
  if (chips.leaveDanger) list.push({ key: "leaveDanger", label: `Leave Danger $${chips.leaveDanger.toFixed(0)}`, amount: chips.leaveDanger });
  return list;
}
