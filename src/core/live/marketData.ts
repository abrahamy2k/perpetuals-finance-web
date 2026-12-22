import type { Decimal } from "../decimal";
import type { GapCandle, GapOutcome } from "../staleGap";
import type { Position } from "../types";
import type { LiveMarket } from "./markets";

/**
 * One source of market data per session: `live` (the venue's public info API
 * and one WebSocket), `saved` (one real answer of the venue, moved by the deterministic walk) or `demo`
 * (the walk over the fixed demo table, for tests). A session picks one when it starts and never mixes them:
 * live mode has no fallback; a feed failure is Stale with writes disabled.
 */

export type MarketDataSource = "live" | "saved" | "demo";

/** Live: venue prices arriving. Stale: no valid mark for 10 s; the last reading stays, writes stop. */
export type FeedState = "loading" | "live" | "stale";

/** `delivering`: the open socket has brought its first price. */
export type ConnectionState = "connecting" | "open" | "delivering" | "closed";

/** The gap a market spent Stale, handed to the liquidation check on Restored. */
export interface RestoredGap {
  readonly staleSince: number;
  readonly restoredAt: number;
  readonly firstRestoredMark: Decimal;
  /** The venue's candles over the gap, when they were read; empty when the request failed or timed out. */
  readonly candles?: readonly GapCandle[] | undefined;
}

/** Open simulated positions of a market, for the gap check on Restored. */
export type OpenPositions = (symbol: string) => readonly Position[];

export type MarketDataEvent =
  | { readonly type: "markets"; readonly markets: readonly LiveMarket[] }
  | { readonly type: "price"; readonly market: LiveMarket; readonly at: number }
  | { readonly type: "stale"; readonly symbol: string; readonly since: number }
  | { readonly type: "restored"; readonly market: LiveMarket; readonly gap: RestoredGap }
  /** The gap check for one open position, emitted after `restored` and before the market's fresh price. */
  | { readonly type: "gapChecked"; readonly positionId: string; readonly symbol: string; readonly outcome: GapOutcome }
  /** The venue answered with an error frame, for example a rejected subscription. */
  | { readonly type: "venueError"; readonly message: string }
  | { readonly type: "connection"; readonly state: ConnectionState; readonly retryInMs?: number | undefined }
  | { readonly type: "error"; readonly message: string };

export type MarketDataListener = (event: MarketDataEvent) => void;

export interface MarketData {
  readonly source: MarketDataSource;
  start(): void;
  stop(): void;
  /** Listens to events; returns a function that stops listening. */
  subscribe(listener: MarketDataListener): () => void;
  /** Markets shown, in the spec's order. In live mode only those the venue lists. */
  markets(): readonly LiveMarket[];
  market(symbol: string): LiveMarket | undefined;
  state(symbol: string): FeedState;
  /** False while the market's price is not live: no ticket, close, add margin, auto close edit or fill. */
  canWrite(symbol: string): boolean;
  /** False while the market's price is not live: resting limit orders and auto close do not trigger. */
  canFill(symbol: string): boolean;
}

/** Copy shown while writes are disabled in live mode. */
export const PRICES_DELAYED = "Prices delayed. Trading resumes when prices update.";

/** Clock and timers, injected so the feed runs the same in tests and in the browser. */
export interface Scheduler {
  now(): number;
  setTimeout(task: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemScheduler: Scheduler = {
  now: () => Date.now(),
  setTimeout: (task, delayMs) => globalThis.setTimeout(task, delayMs),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};
