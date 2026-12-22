import type { Decimal } from "./decimal";
import { ONE, cents } from "./decimal";
import { dollars } from "./format";
import type { CloseEstimate } from "./position";
import type { OrderPreview } from "./ticket";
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

/** A row of Wallet's USDC activity: a cash move with the title it reads under. */
export interface CashRow extends CashMove {
  readonly title: string;
}

type OrderLine = Pick<OrderPreview, "marketSymbol" | "direction" | "margin" | "fee">;

/** "Opened XRP long". */
export function openedRow({ marketSymbol, direction, margin, fee }: OrderLine): CashRow {
  return { title: `Opened ${marketSymbol.replace(/-USD$/, "")} ${direction}`, ...openCash(margin, fee) };
}

/** "Limit long placed": the margin moves to reserved. */
export function limitPlacedRow({ direction, margin }: OrderLine): CashRow {
  return { title: `Limit ${direction} placed`, amount: margin.negated(), note: "Reserved" };
}

/** "Limit long filled": the margin was already reserved, so only the fee leaves available. */
export function limitFilledRow({ direction, fee }: OrderLine): CashRow {
  return { title: `Limit ${direction} filled`, amount: cents(fee).negated(), note: "Fee at fill" };
}

/** "Limit long cancelled": the reserved margin comes back. */
export function limitCancelledRow({ direction, margin }: Pick<OrderLine, "direction" | "margin">): CashRow {
  return { title: `Limit ${direction} cancelled`, amount: margin, note: "To available" };
}

/** "Margin added": from available to the position. */
export function marginAddedRow(amount: Decimal): CashRow {
  return { title: "Margin added", amount: amount.negated(), note: "To position" };
}

/** "Sent USDC": the amount and the network fee leave together. */
export function sentRow(amount: Decimal, fee: Decimal): CashRow {
  return { title: "Sent USDC", amount: amount.plus(fee).negated(), note: `Incl. ${dollars(fee)} fee` };
}

/** "Add funds". */
export function addFundsRow(amount: Decimal): CashRow {
  return { title: "Add funds", amount, note: "To available" };
}

/** "Closed 50%", or "Margin and result back" when nothing stays open. */
export function closedRow(share: Decimal, cash: Pick<CloseCash, "returned" | "note">): CashRow {
  const title = share.greaterThanOrEqualTo(ONE) ? "Margin and result back" : `Closed ${share.times(100).toDecimalPlaces(0).toString()}%`;
  return { title, amount: cash.returned, note: cash.note };
}

/** "Reward": a row of its own, above the open that earned it. */
export function rewardRow(amount: Decimal): CashRow {
  return { title: "Reward", amount, note: "To available" };
}
