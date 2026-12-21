import type { Decimal } from "./decimal";
import { cents } from "./decimal";
import { dollars } from "./format";
import type { CloseEstimate } from "./position";
import type { Position, TradingRules } from "./types";

/**
 * The cash ledger (flows.md §7, v2.6): every fill moves cents. Gross PnL and each fee round half up to
 * the cent and the fee is charged at its own fill, so a Wallet row is exactly the change in available it
 * caused, and a position's result after fees is the sum of its cash rows (gross − open fee − close fee).
 */

export interface CashMove {
  /** The change in available, in cents (negative for money out). */
  readonly amount: Decimal;
  /** What is inside it, the row's second line: "Incl. $0.18 fee", "After $0.52 fee", "Reserved". */
  readonly note: string;
}

/** An open: margin and the open fee leave available. */
export function openCash(margin: Decimal, fee: Decimal): CashMove {
  const charged = cents(fee);
  return { amount: margin.plus(charged).negated(), note: `Incl. ${dollars(charged)} fee` };
}

export interface CloseCash {
  /** Gross PnL of the closed share, in cents. */
  readonly gross: Decimal;
  /** This close's fee, in cents. */
  readonly fee: Decimal;
  /** The closed share of the margin plus gross minus the fee: what goes back to available. */
  readonly returned: Decimal;
  /** The share of the open fee this close carries (the open fee scales with the size still open). */
  readonly openFee: Decimal;
  /** Result after fees for the closed share: gross − its open fee − its close fee. */
  readonly result: Decimal;
  readonly note: string;
}

/** A close (or a take profit or stop loss) of `estimate.share` of `position`, settled in cents. */
export function closeCash(position: Position, estimate: CloseEstimate, rules: TradingRules): CloseCash {
  const gross = cents(estimate.grossPnL);
  const fee = cents(estimate.fee);
  const returned = cents(position.margin.times(estimate.share)).plus(gross).minus(fee);
  const openFee = cents(position.size.times(estimate.share).times(rules.feeRate));
  // The result is the estimate's own result after fees: one definition for every place that shows it.
  return { gross, fee, returned, openFee, result: estimate.resultAfterFees, note: `After ${dollars(fee)} fee` };
}
