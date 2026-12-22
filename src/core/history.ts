import type { Decimal } from "./decimal";
import { ONE, exact, whole } from "./decimal";
import { DEMO_RULES } from "./demoData";
import { dollars, leverage, signedDollars } from "./format";
import { addFundsRow, closeCash, closedRow, openedRow } from "./ledger";
import type { CashRow } from "./ledger";
import { fee } from "./math";
import { closeEstimate, snapshot } from "./position";
import type { Direction, Position, TradingRules } from "./types";

/**
 * Positions history and its rows. The seeded rows are the demo account's past;
 * rows added in a visit carry their own time. Times are relative, never a hardcoded date.
 */
export interface HistoryEntry {
  readonly id: string;
  readonly title: string;
  /** Market and leverage, or the counterparty. */
  readonly detail: string;
  /** Right column, top: a size, a result or an amount. */
  readonly value: string;
  readonly tone: "neutral" | "gain" | "loss";
  /** Right column, bottom: margin, "After fees" or a note. */
  readonly note?: string | undefined;
  /** The base asset for the coin mark; undefined for cash rows. */
  readonly asset?: string | undefined;
  readonly at: number;
  /** The open position the event belongs to, if any: the position's Recent activity lists by it, never by market. */
  readonly positionId?: string | undefined;
  /** How the row reads in Wallet's USDC activity, when it moved available. */
  readonly cash?: { readonly title: string; readonly detail: string; readonly value: string; readonly note: string } | undefined;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * When each seeded event happened, in hours before the visit started.
 * Shared with the iOS build through the vectors; the list is shown sorted by time, never in seed order.
 */
export const SEEDED_LEDGER_HOURS: Readonly<Record<string, number>> = {
  "h-sol": 48,
  "h-eth": 26,
  "h-xrp": 54,
  "h-trx": 72,
  "h-funding": 1,
  "h-funds": 96,
};

/** When each seeded position opened, in hours before the visit (shared with iOS through the vectors). */
export const SEEDED_OPEN_HOURS: Readonly<Record<string, number>> = {
  "demo-sol-long": 48,
  "demo-eth-short": 26,
  "demo-doge-long": 48,
};

/** The seeded positions' open times, for a visit that started at `now`; a row's entry line reads them. */
export function seededOpenedAt(now: number): ReadonlyMap<string, number> {
  return new Map(Object.entries(SEEDED_OPEN_HOURS).map(([id, hours]) => [id, now - hours * HOUR] as const));
}

/** When a seeded event happened, for a visit that started at `now`. */
export const seededAt = (id: string, now: number): number => now - (SEEDED_LEDGER_HOURS[id] ?? 0) * HOUR;

/** A core cash row as Wallet shows it. */
const wallet = (row: CashRow, detail: string) => ({ title: row.title, detail, value: cashAmount(row.amount), note: row.note });

/** Two positions that ended before the visit. Their prices give the move and are never shown. */
const past = (marketSymbol: string, direction: Direction, margin: number, times: number, entry: string): Position => ({
  id: `past-${marketSymbol}`,
  marketSymbol,
  direction,
  leverage: times,
  margin: whole(margin),
  size: whole(margin * times),
  entryPrice: exact(entry),
  autoClose: {},
});
const PAST_XRP = past("XRP-USD", "long", 100, 10, "3.40");
const PAST_TRX = past("TRX-USD", "short", 50, 5, "0.3340");

/**
 * The demo account's past, in seed order; `newestFirst` gives the order every list shows. Its amounts come
 * from sizes and fees through the ledger, so each Wallet row explains its change at the fee in force.
 */
export function seededHistory(now: number, rules: TradingRules = DEMO_RULES): HistoryEntry[] {
  const opened = (id: string, positionId: string, asset: string, direction: Direction, margin: number, times: number): HistoryEntry => {
    const marketSymbol = `${asset}-USD`;
    const size = whole(margin * times);
    const detail = `${marketSymbol} ${leverage(times)}`;
    return {
      id,
      title: `Opened ${direction}`,
      detail,
      value: dollars(size),
      tone: "neutral",
      note: `Margin ${dollars(whole(margin))}`,
      asset,
      at: seededAt(id, now),
      positionId,
      cash: wallet(openedRow({ marketSymbol, direction, margin: whole(margin), fee: fee(size, rules.feeRate) }), detail),
    };
  };
  const ended = (position: Position, exit: string) => closeCash(position, closeEstimate(snapshot(position, exact(exit), rules), ONE, rules), rules);
  const xrp = ended(PAST_XRP, "3.52");
  const trx = ended(PAST_TRX, "0.3412");
  const funding = { detail: "ETH-USD", value: signedDollars(exact("-0.06")), note: "On $1,500.00" };
  const funds = wallet(addFundsRow(whole(500)), "USDC");
  return [
    opened("h-sol", "demo-sol-long", "SOL", "long", 70, 5),
    opened("h-eth", "demo-eth-short", "ETH", "short", 150, 10),
    {
      id: "h-xrp",
      title: "Closed long",
      detail: "XRP-USD 10X",
      value: signedDollars(xrp.result),
      tone: "gain",
      note: "After fees",
      asset: "XRP",
      at: seededAt("h-xrp", now),
      cash: wallet(closedRow(ONE, xrp), "XRP-USD 10X"),
    },
    {
      id: "h-trx",
      title: "Stop loss · short",
      detail: "TRX-USD 5X",
      value: signedDollars(trx.result),
      tone: "loss",
      note: "After fees",
      asset: "TRX",
      at: seededAt("h-trx", now),
    },
    {
      id: "h-funding",
      title: "Funding",
      ...funding,
      tone: "loss",
      asset: "ETH",
      at: seededAt("h-funding", now),
      positionId: "demo-eth-short",
      cash: { title: "Funding", ...funding },
    },
    { id: "h-funds", ...funds, tone: "neutral", at: seededAt("h-funds", now), cash: funds },
  ];
}

/**
 * Every activity list's order: by event time, newest first. `entries` is in the
 * order the events were recorded; two events at the same time show the later recorded one first.
 */
export function newestFirst<T extends { readonly at: number }>(entries: readonly T[]): T[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.at - a.entry.at || b.index - a.index)
    .map(({ entry }) => entry);
}

/** A position's Recent activity: its own events, newest first, matched by position id. */
export function activityFor<T extends { readonly at: number; readonly positionId?: string | undefined }>(
  entries: readonly T[],
  positionId: string,
): T[] {
  return newestFirst(entries).filter((entry) => entry.positionId === positionId);
}

/** The compact form only: "Just now", "12 min ago", "2h ago", "1d ago", "3d ago". */
export function relativeTime(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < 60_000) return "Just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / 60_000)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h ago`;
  return `${Math.floor(elapsed / DAY)}d ago`;
}

/** A neutral cash amount with its sign, as the history shows sends and funds. */
export function cashAmount(amount: Decimal): string {
  return amount.isNegative() ? signedDollars(amount) : `+${dollars(amount)}`;
}
