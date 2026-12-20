import type { Decimal } from "./decimal";
import type { CloseEstimate } from "./position";
import { closeEstimate, snapshot } from "./position";
import { ONE } from "./decimal";
import type { Position, TradingRules } from "./types";

/**
 * What a new mark does to an open position (flows.md §3 and §6): liquidation first, then the stop
 * loss and the take profit, which trigger on the mark. A triggered auto close fills at its own price.
 */
export type Trigger =
  | { readonly type: "liquidated"; readonly price: Decimal }
  | { readonly type: "stopLoss" | "takeProfit"; readonly price: Decimal; readonly estimate: CloseEstimate };

export function checkTrigger(position: Position, mark: Decimal, rules: TradingRules): Trigger | undefined {
  const now = snapshot(position, mark, rules);
  if (now.isLiquidated) return { type: "liquidated", price: now.liquidationPrice };
  const long = position.direction === "long";
  const { stopLoss, takeProfit } = position.autoClose;
  const fill = (type: "stopLoss" | "takeProfit", price: Decimal): Trigger => ({
    type,
    price,
    estimate: closeEstimate(snapshot(position, price, rules), ONE, rules),
  });
  if (stopLoss && (long ? mark.lessThanOrEqualTo(stopLoss) : mark.greaterThanOrEqualTo(stopLoss))) return fill("stopLoss", stopLoss);
  if (takeProfit && (long ? mark.greaterThanOrEqualTo(takeProfit) : mark.lessThanOrEqualTo(takeProfit))) return fill("takeProfit", takeProfit);
  return undefined;
}
