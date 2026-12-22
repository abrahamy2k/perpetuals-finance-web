import { stateLabel } from "./copy";
import { riskPercent } from "./format";
import { SAVED_DAY } from "./live/savedSnapshot";
import { METER_STYLE } from "./meterStyle";
import type { PositionSnapshot } from "./position";
import type { RiskState } from "./risk";
import { sortedByRisk } from "./risk";

/**
 * The 1440 context panel: presentation only, it reads what the core already knows,
 * the riskiest open position as the app ranks it, its figure at its state width and its full label.
 */
export type ContextReading =
  | {
      readonly positionId: string;
      readonly title: string;
      readonly figure: string;
      readonly state: RiskState;
      readonly label: string | undefined;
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
    figure: riskPercent(riskiest.risk.distanceToLiquidation),
    state,
    label: stateLabel(riskiest.assessment),
    style: METER_STYLE[state],
  };
}

/** The rule, in the panel's words. Safe's own rule stays only in Add margin. */
export const CONTEXT_RULE =
  "Caution starts under 5% to liquidation, or once over half of what a position can lose is lost. Danger starts under 2%, or once over 80% is lost. Between 45% and half lost, a position keeps the state it had, so it never flickers between the two. The figure narrows on the Leverage, Review, Position and Add margin screens.";

/** Where a visit's prices come from: live, the saved prices of the venue, or the fixed table of the tests. */
export type PriceSource = "live" | "saved" | "table";

export function contextDemoLine(source: PriceSource): string {
  if (source === "live") return "Prices from Hyperliquid's public feed. Orders and funds are simulated.";
  if (source === "saved") return `Example prices from ${SAVED_DAY}, moved by a script. Orders and funds are simulated.`;
  return "Demo data. Prices follow a scripted walk. No real orders or funds.";
}
