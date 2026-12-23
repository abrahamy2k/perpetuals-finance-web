import { distanceText, rowStateLabel, stateLabel } from "./copy";
import { METER_STYLE } from "./meterStyle";
import type { PositionSnapshot } from "./position";
import type { RiskState } from "./risk";
import { sortedByRisk } from "./risk";

/**
 * The 1440 context panel: presentation only, it reads what the core already knows,
 * the riskiest open position as the app ranks it, its figure at its state width and its label.
 */
export type ContextReading =
  | {
      readonly positionId: string;
      readonly title: string;
      readonly figure: string;
      readonly state: RiskState;
      /** In full, for a screen reader. */
      readonly label: string | undefined;
      /** As it is drawn. */
      readonly short: string | undefined;
      readonly style: { readonly wdth: number; readonly wght: number };
    }
  | { readonly positionId: undefined; readonly empty: string };

export function contextReading(snapshots: readonly PositionSnapshot[]): ContextReading {
  const riskiest = sortedByRisk(snapshots)[0];
  if (!riskiest) return { positionId: undefined, empty: "No open positions." };
  const state = riskiest.assessment.state;
  return {
    positionId: riskiest.position.id,
    title: `${riskiest.position.marketSymbol.replace(/-USD$/, "")} ${riskiest.position.direction}`,
    figure: distanceText(riskiest.risk.distanceToLiquidation, riskiest.liquidationPrice),
    state,
    label: stateLabel(riskiest.assessment),
    short: rowStateLabel(riskiest.assessment),
    style: METER_STYLE[state],
  };
}

/** What the figure's width says, in the panel's words. */
export const CONTEXT_RULE = "The figure narrows as liquidation gets closer.";

/** Where a visit's prices come from: live, the saved prices of the venue, or the fixed table of the tests. */
export type PriceSource = "live" | "saved" | "table";

export function contextDemoLine(source: PriceSource): string {
  if (source === "live") return "Prices from Hyperliquid's public feed. Orders and funds are simulated.";
  // The screen where example prices are chosen says what they are, and nothing after it repeats it.
  if (source === "saved") return "Orders and funds are simulated.";
  return "Demo data. Prices follow a scripted walk. No real orders or funds.";
}
