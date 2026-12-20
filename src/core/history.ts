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
  /** How the row reads in Wallet's USDC activity, when it moved available (flows.md §7, ruling 11). */
  readonly cash?: { readonly title: string; readonly detail: string; readonly value: string; readonly note: string } | undefined;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The demo account's past, relative to when the visit starts, in the order of flows.md §7 and Figma 1507:2637. */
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
      at: now - 2 * HOUR,
      cash: { title: "Opened SOL long", detail: "Margin to position", value: "−$70.00", note: "From available" },
    },
    {
      id: "h-eth",
      title: "Opened short",
      detail: "ETH-USD 10X",
      value: "$1,500.00",
      tone: "neutral",
      note: "Margin $150.00",
      asset: "ETH",
      at: now - DAY - 2 * HOUR,
      cash: { title: "Opened ETH short", detail: "Margin to position", value: "−$150.00", note: "From available" },
    },
    {
      id: "h-xrp",
      title: "Closed long",
      detail: "XRP-USD 10X",
      value: signedDollars(exact("34.28")),
      tone: "gain",
      note: "After fees",
      asset: "XRP",
      at: now - 2 * DAY,
      cash: { title: "Margin and result returned", detail: "XRP-USD 10X", value: "+$134.28", note: "After fees" },
    },
    {
      id: "h-trx",
      title: "Stop loss · short",
      detail: "TRX-USD 5X",
      value: signedDollars(exact("-5.64")),
      tone: "loss",
      note: "After fees",
      asset: "TRX",
      at: now - 3 * DAY,
    },
    {
      id: "h-funding",
      title: "Funding",
      detail: "ETH-USD",
      value: signedDollars(exact("-0.06")),
      tone: "loss",
      note: "On $1,500.00",
      asset: "ETH",
      at: now - HOUR,
    },
    {
      id: "h-funds",
      title: "Add funds",
      detail: "USDC",
      value: signedDollars(exact("500")),
      tone: "neutral",
      note: "To available",
      at: now - 4 * DAY,
      cash: { title: "Add funds", detail: "USDC", value: "+$500.00", note: "To available" },
    },
  ];
}

/** "Just now", "12 min ago", "2h ago", "Yesterday", "3 days ago". */
export function relativeTime(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < 60_000) return "Just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / 60_000)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h ago`;
  if (elapsed < 2 * DAY) return "Yesterday";
  return `${Math.floor(elapsed / DAY)} days ago`;
}

/** A neutral cash amount with its sign, as the history shows sends and funds. */
export function cashAmount(amount: Decimal): string {
  return amount.isNegative() ? signedDollars(amount) : `+${dollars(amount)}`;
}
