import type { Decimal } from "./decimal";
import { NO_WARNING, distanceText, hasLiquidationPrice, meterStateLabel } from "./copy";
import { dollars, liquidationPrice } from "./format";
import type { RiskState } from "./risk";
import { meterPosition } from "./risk";
import type { OrderTicket } from "./ticket";
import { orderPreview } from "./ticket";
import type { TradingRules } from "./types";

/**
 * Everything the Leverage sheet shows at one ruler step, worked out once per step when the
 * sheet opens so a drag only paints. The liquidation price rounds
 * toward the mark and the distance rounds down, so no figure reads safer than the exact one.
 */
export interface LeverageReading {
  readonly leverage: number;
  readonly size: string;
  /** The liquidation price; none for a long at 1X. */
  readonly liquidation: string | undefined;
  readonly distance: string;
  readonly state: RiskState;
  /** The line under the meter. The card has none while no warning applies, and this is empty. */
  readonly stateLabel: string;
  /** Meter marker position, 0 to 1 over 0 to 20% (pinned at the far end beyond). */
  readonly meter: number;
  /** What the slider reads aloud. */
  readonly valueText: string;
}

const WORD: Record<RiskState, string> = { safe: NO_WARNING, caution: "Caution", danger: "Danger" };

export function riskWord(state: RiskState): string {
  return WORD[state];
}

export function leverageReadings(ticket: OrderTicket, margin: Decimal, rules: TradingRules): LeverageReading[] {
  const readings: LeverageReading[] = [];
  for (let leverage = 1; leverage <= ticket.market.maxLeverage; leverage += 1) {
    const preview = orderPreview({ ...ticket, amountMode: "margin", leverage }, margin, rules);
    const state = preview.assessment.state;
    const liquidation = hasLiquidationPrice(preview.liquidationPrice) ? liquidationPrice(preview.liquidationPrice, ticket.direction) : undefined;
    const distance = distanceText(preview.distanceToLiquidation, preview.liquidationPrice);
    const side = ticket.direction === "long" ? "below" : "above";
    readings.push({
      leverage,
      size: dollars(preview.size),
      liquidation,
      distance,
      state,
      meter: meterPosition(preview.distanceToLiquidation).fraction.toNumber(),
      stateLabel: meterStateLabel(preview.assessment) ?? "",
      valueText: `${leverage}X. ${liquidation ? `Liquidation price ${liquidation}, ${distance} ${side}` : "No liquidation price"}. ${WORD[state]}.`,
    });
  }
  return readings;
}

export interface LeverageChip {
  readonly label: string;
  readonly leverage: number;
  readonly accessibleName: string;
}

/** Min, 2X, 5X, 10X and Max. Steps above the market maximum are left out. */
export function leverageChips(maxLeverage: number): LeverageChip[] {
  const steps = [2, 5, 10].filter((step) => step < maxLeverage);
  return [
    { label: "Min", leverage: 1, accessibleName: "Min, 1X" },
    ...steps.map((step) => ({ label: `${step}X`, leverage: step, accessibleName: `${step}X` })),
    { label: "Max", leverage: maxLeverage, accessibleName: `Max, ${maxLeverage}X` },
  ];
}

export type LeverageHaptic = "selection" | "impactLight" | "decrease" | "increase";

const RANK: Record<RiskState, number> = { safe: 0, caution: 1, danger: 2 };

/**
 * The haptic for a detent: entering a worse state is `decrease`, leaving one is
 * `increase`, each replacing that detent's `selection`; 1X and the market maximum are `impactLight`.
 */
export function leverageHaptic(from: LeverageReading, to: LeverageReading, maxLeverage: number): LeverageHaptic {
  const change = RANK[to.state] - RANK[from.state];
  if (change > 0) return "decrease";
  if (change < 0) return "increase";
  if (to.leverage === 1 || to.leverage === maxLeverage) return "impactLight";
  return "selection";
}
