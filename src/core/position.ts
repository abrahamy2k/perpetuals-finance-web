import type { Decimal } from "./decimal";
import { ZERO, cents } from "./decimal";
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
  /** `M − mmr × S`: what the position can lose before liquidation. */
  readonly largestLoss: Decimal;
  /** Gap between entry and liquidation as a fraction of the mark: the entry tick on the full meter. */
  readonly entryGap: Decimal;
}

export function liquidationPriceOf(position: Position, rules: TradingRules): Decimal {
  return TradingMath.liquidationPrice(
    position.direction,
    position.entryPrice,
    position.margin,
    position.size,
    rules.maintenanceMarginRate,
  );
}

export function snapshot(position: Position, markPrice: Decimal, rules: TradingRules): PositionSnapshot {
  const { direction, entryPrice, margin, size } = position;
  const quantity = TradingMath.quantity(size, entryPrice);
  const liquidationPrice = liquidationPriceOf(position, rules);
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
    largestLoss: TradingMath.largestLoss(margin, size, rules.maintenanceMarginRate),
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
