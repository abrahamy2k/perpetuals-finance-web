import type { Decimal } from "./decimal";
import { exact } from "./decimal";
import { dollars, signedDollars } from "./format";

/**
 * Positions history and its rows (flows.md §7 and §8). The seeded rows are the demo account's past;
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
  /** The open position the event belongs to, if any: P2 Recent activity lists by it, never by market (flows.md §5 J). */
  readonly positionId?: string | undefined;
  /** How the row reads in Wallet's USDC activity, when it moved available (flows.md §7, ruling 11). */
  readonly cash?: { readonly title: string; readonly detail: string; readonly value: string; readonly note: string } | undefined;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * When each seeded event happened, in hours before the visit started (flows.md §7 seeded ledger, v2.4).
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

/** The demo account's past, in seed order; `newestFirst` gives the order every list shows. */
export function seededHistory(now: number): HistoryEntry[] {
  return [
    {
      id: "h-sol",
      title: "Opened long",
      detail: "SOL-USD 5X",
      value: "$350.00",
      tone: "neutral",
      note: "Margin $70.00",
      asset: "SOL",
      at: seededAt("h-sol", now),
      positionId: "demo-sol-long",
      cash: { title: "Opened SOL long", detail: "SOL-USD 5X", value: "−$70.18", note: "Incl. $0.18 fee" },
    },
    {
      id: "h-eth",
      title: "Opened short",
      detail: "ETH-USD 10X",
      value: "$1,500.00",
      tone: "neutral",
      note: "Margin $150.00",
      asset: "ETH",
      at: seededAt("h-eth", now),
      positionId: "demo-eth-short",
      cash: { title: "Opened ETH short", detail: "ETH-USD 10X", value: "−$150.75", note: "Incl. $0.75 fee" },
    },
    {
      id: "h-xrp",
      title: "Closed long",
      detail: "XRP-USD 10X",
      // The result is the sum of its cash rows: −$100.50 at open, +$134.77 at close (flows.md §7, v2.6).
      value: signedDollars(exact("34.27")),
      tone: "gain",
      note: "After fees",
      asset: "XRP",
      at: seededAt("h-xrp", now),
      cash: { title: "Margin and result back", detail: "XRP-USD 10X", value: "+$134.77", note: "After $0.52 fee" },
    },
    {
      id: "h-trx",
      title: "Stop loss · short",
      detail: "TRX-USD 5X",
      value: signedDollars(exact("-5.65")),
      tone: "loss",
      note: "After fees",
      asset: "TRX",
      at: seededAt("h-trx", now),
    },
    {
      id: "h-funding",
      title: "Funding",
      detail: "ETH-USD",
      value: signedDollars(exact("-0.06")),
      tone: "loss",
      note: "On $1,500.00",
      asset: "ETH",
      at: seededAt("h-funding", now),
      positionId: "demo-eth-short",
      cash: { title: "Funding", detail: "ETH-USD", value: "−$0.06", note: "On $1,500.00" },
    },
    {
      id: "h-funds",
      title: "Add funds",
      detail: "USDC",
      value: signedDollars(exact("500")),
      tone: "neutral",
      note: "To available",
      at: seededAt("h-funds", now),
      cash: { title: "Add funds", detail: "USDC", value: "+$500.00", note: "To available" },
    },
  ];
}

/**
 * Every activity list's order (flows.md §7, v2.4): by event time, newest first. `entries` is in the
 * order the events were recorded; two events at the same time show the later recorded one first.
 */
export function newestFirst<T extends { readonly at: number }>(entries: readonly T[]): T[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.at - a.entry.at || b.index - a.index)
    .map(({ entry }) => entry);
}

/** P2 Recent activity: that position's own events, newest first, matched by position id (flows.md §5 J). */
export function activityFor<T extends { readonly at: number; readonly positionId?: string | undefined }>(
  entries: readonly T[],
  positionId: string,
): T[] {
  return newestFirst(entries).filter((entry) => entry.positionId === positionId);
}

/** The compact form only (flows.md §7, v2.3): "Just now", "12 min ago", "2h ago", "1d ago", "3d ago". */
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
