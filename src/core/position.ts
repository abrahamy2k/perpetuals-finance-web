import type { Decimal } from "./decimal";
import { ZERO, cents } from "./decimal";
import * as TradingMath from "./math";
import type { RiskReading } from "./risk";
import type { Position, TradingRules } from "./types";

/** A position valued at one mark price. Values are exact; rounding happens at display. */
export interface PositionSnapshot {
  readonly position: Position;
  readonly markPrice: Decimal;
  readonly size: Decimal;
  readonly quantity: Decimal;
  readonly liquidationPrice: Decimal;
  readonly unrealisedPnL: Decimal;
  /** Unrealised PnL divided by margin, as a fraction. */
  readonly returnOnMargin: Decimal;
  readonly risk: RiskReading;
  readonly isLiquidated: boolean;
}

export function positionSize(position: Position): Decimal {
  return TradingMath.size(position.margin, position.leverage);
}

export function snapshot(position: Position, markPrice: Decimal, rules: TradingRules): PositionSnapshot {
  const size = positionSize(position);
  const quantity = TradingMath.quantity(size, position.entryPrice);
  const liquidationPrice = TradingMath.liquidationPrice(
    position.direction,
    position.entryPrice,
    position.leverage,
    rules.maintenanceMarginRate,
  );
  const pnl = TradingMath.unrealisedPnL(position.direction, quantity, position.entryPrice, markPrice);
  return {
    position,
    markPrice,
    size,
    quantity,
    liquidationPrice,
    unrealisedPnL: pnl,
    returnOnMargin: TradingMath.returnOnMargin(pnl, position.margin),
    risk: {
      distanceToLiquidation: TradingMath.distanceToLiquidation(markPrice, liquidationPrice),
      bufferLeft: TradingMath.bufferLeft(pnl, position.margin, position.leverage, rules.maintenanceMarginRate),
    },
    isLiquidated:
      position.direction === "long"
        ? markPrice.lessThanOrEqualTo(liquidationPrice)
        : markPrice.greaterThanOrEqualTo(liquidationPrice),
  };
}

export interface AccountSummary {
  readonly available: Decimal;
  readonly marginInPositions: Decimal;
  readonly unrealisedPnL: Decimal;
  readonly equity: Decimal;
}

/**
 * Each position's PnL is settled to the cent before it is added, so the total
 * always equals the sum of the rows the user can see.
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
