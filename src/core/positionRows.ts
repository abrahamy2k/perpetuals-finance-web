import type { Decimal } from "./decimal";
import type { PositionSnapshot } from "./position";
import type { RiskState } from "./risk";
import { RISK_STATES, nextRiskState } from "./risk";

/**
 * The open positions as Positions lists them: which form each takes, and in what order. A position in Caution or
 * Danger is a card, a Safe one is a quiet row. The state here is held through the return band, so a price that
 * wobbles on a threshold does not make a position change form back and forth while someone looks at it.
 */
export interface HeldRow {
  readonly id: string;
  readonly state: RiskState;
  readonly margin: Decimal;
  readonly size: Decimal;
}

/** The list for these readings, riskiest first: state, then distance. `previous` is the list on screen. */
export function heldRows(previous: readonly HeldRow[], snapshots: readonly PositionSnapshot[]): readonly HeldRow[] {
  const before = new Map(previous.map((row) => [row.id, row]));
  return snapshots
    .map((snapshot) => {
      const { id, margin, size } = snapshot.position;
      const last = before.get(id);
      // Adding margin or closing a part is the person's own doing: the state is read fresh.
      const priceDriven = last !== undefined && last.margin.equals(margin) && last.size.equals(size);
      const state = nextRiskState(priceDriven ? last.state : undefined, snapshot.risk);
      return { row: { id, state, margin, size }, distance: snapshot.risk.distanceToLiquidation };
    })
    .toSorted((a, b) => {
      const byState = RISK_STATES.indexOf(b.row.state) - RISK_STATES.indexOf(a.row.state);
      return byState !== 0 ? byState : a.distance.comparedTo(b.distance);
    })
    .map((item) => item.row);
}

/** Whether two lists would draw the same. */
export function sameRows(a: readonly HeldRow[], b: readonly HeldRow[]): boolean {
  return (
    a.length === b.length &&
    a.every((row, i) => {
      const other = b[i];
      return other !== undefined && row.id === other.id && row.state === other.state && row.margin.equals(other.margin) && row.size.equals(other.size);
    })
  );
}
