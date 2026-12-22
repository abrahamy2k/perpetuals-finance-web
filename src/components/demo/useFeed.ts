"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Decimal } from "@/core/decimal";
import { Decimal as Exact, ONE, exact } from "@/core/decimal";
import { DEMO_SOL_STATS } from "@/core/demoData";
import type { LiveMarket } from "@/core/live";
import { STALE_AFTER_MS, createMarketData } from "@/core/live";
import type { Position } from "@/core/types";
import type { FeedMode, ScriptedMove } from "./feedMode";
import type { ChartSeries, GapHandler, LiveFeed } from "./liveFeed";
import { NO_POINTS } from "./liveFeed";
import type { PricePoint } from "./priceHistory";
import { appendPoint, backfill } from "./priceHistory";

/** Seed of the scripted prices: the same walk on every visit, in tests and in recordings. */
export const DEMO_SEED = 7n;

/**
 * Scripted prices step every 3 s. The shared step (up to 15 basis points) stays as it is. Together with the
 * 0.50% Price moved threshold, a normal review passes and a long wait still asks for the new price.
 */
export const DEMO_STEP_MS = 3_000;

/** Where a visit's prices come from. `saved`: the venue's answer of 22 December 2026. `table`: the invented table, for tests. */
export type ScriptedSource = "saved" | "table";

/** Prices as the screens read them, from any source. The account is valued on them elsewhere. */
export interface PriceFeed {
  readonly markets: ReadonlyMap<string, LiveMarket>;
  /** The markets lists are ordered by: on live prices, as of the last minute. */
  readonly ranking: ReadonlyMap<string, LiveMarket>;
  readonly chart: (symbol: string) => ChartSeries;
  /** Says which chart is on screen, or none; on live prices this asks for its candles, and again after an error. */
  readonly openChart: (symbol: string | undefined) => void;
  /** When each market last had a mark. */
  readonly lastUpdate: ReadonlyMap<string, number>;
  /** Ten seconds without a valid mark, or a lost connection. */
  readonly isStale: (symbol: string) => boolean;
  /** The feed never connected (error mode) until Try again. */
  readonly feedError: boolean;
  readonly retry: () => void;
  /** Live prices check, when they return, whether a position was liquidated meanwhile. */
  readonly connect: (positions: () => readonly Position[], onGap: GapHandler) => void;
  readonly now: number;
}

const nothing = () => undefined;

/** A clock for "Last updated" and for relative times. */
function useNow(started: number): number {
  const [now, setNow] = useState(started);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/**
 * 24h change kept consistent with the walk: the market's opening change applies to the opening price, and the
 * walk's move since then compounds on it, so the figure never contradicts the price beside it.
 */
function walkedChange(market: LiveMarket, opening: LiveMarket | undefined): Decimal | undefined {
  if (opening?.change24h === undefined || opening.price.isZero()) return market.change24h;
  return ONE.plus(opening.change24h).times(market.price.dividedBy(opening.price)).minus(ONE);
}

/** The scripted prices: the deterministic walk over every market of its source. */
export function useScriptedFeed(source: ScriptedSource, feed: FeedMode = "walk", move?: ScriptedMove): PriceFeed {
  const from = source === "saved" ? "saved" : "demo";
  const [mode, setMode] = useState<FeedMode>(feed);
  const [started] = useState(() => Date.now());
  const now = useNow(started);
  const [opening] = useState<ReadonlyMap<string, LiveMarket>>(
    () => new Map(createMarketData({ source: from, seed: DEMO_SEED }).markets().map((m) => [m.symbol, m] as const)),
  );
  const [markets, setMarkets] = useState(opening);
  /** Chart points per market: the seeded day before the visit, then every mark of the visit. */
  const [history, setHistory] = useState<ReadonlyMap<string, readonly PricePoint[]>>(
    () => new Map([...opening.values()].map((m) => [m.symbol, backfill(m.symbol, m.price.toNumber(), m.change24h?.toNumber() ?? 0, started)] as const)),
  );
  const [lastUpdate, setLastUpdate] = useState<ReadonlyMap<string, number>>(
    () => new Map(mode === "error" ? [] : [...opening.keys()].map((symbol) => [symbol, started] as const)),
  );

  // Frozen: no walk. A scripted move, if any, lands once, as a Price moved capture needs.
  useEffect(() => {
    if (mode !== "frozen" || !move) return undefined;
    const timer = window.setTimeout(() => {
      const at = Date.now();
      setMarkets((current) => {
        const market = current.get(move.symbol);
        if (!market) return current;
        const moved = { ...market, price: exact(move.price) };
        return new Map(current).set(move.symbol, { ...moved, change24h: walkedChange(moved, opening.get(move.symbol)) });
      });
      setHistory((current) => new Map(current).set(move.symbol, appendPoint(current.get(move.symbol) ?? [], { t: at, p: Number(move.price) })));
    }, move.afterMs);
    return () => window.clearTimeout(timer);
  }, [mode, move, opening]);

  useEffect(() => {
    if (mode === "error" || mode === "frozen") return undefined;
    const data = createMarketData({ source: from, seed: DEMO_SEED, stepEveryMs: DEMO_STEP_MS });
    let steps = 0;
    const stop = data.subscribe((event) => {
      if (event.type !== "price") return;
      // In stale mode the feed goes quiet after the first steps, so every market goes Stale 10 s later.
      if (mode === "stale" && (steps += 1) > opening.size * 2) return;
      const at = Date.now();
      const market = { ...event.market, change24h: walkedChange(event.market, opening.get(event.market.symbol)) };
      setMarkets((current) => new Map(current).set(market.symbol, market));
      setLastUpdate((current) => new Map(current).set(market.symbol, at));
      setHistory((current) => new Map(current).set(market.symbol, appendPoint(current.get(market.symbol) ?? [], { t: at, p: market.price.toNumber() })));
    });
    data.start();
    return () => {
      stop();
      data.stop();
    };
  }, [mode, from, opening]);

  const chart = (symbol: string): ChartSeries => {
    const points = history.get(symbol) ?? [];
    // The table gives a 24h high for SOL alone; on the saved prices it is the chart's own.
    const high = source === "table" ? (symbol === "SOL-USD" ? DEMO_SOL_STATS.high24h : undefined) : points.length > 0 ? new Exact(Math.max(...points.map((p) => p.p)).toFixed(8)) : undefined;
    return { status: "ready", points: { minute: points, hour: points, day: points }, high24h: high };
  };
  const isStale = (symbol: string) => {
    if (mode === "frozen") return false;
    const at = lastUpdate.get(symbol);
    return at === undefined || now - at > STALE_AFTER_MS;
  };

  return {
    markets,
    ranking: markets,
    chart,
    openChart: nothing,
    lastUpdate,
    isStale,
    feedError: mode === "error",
    retry: () => setMode("walk"),
    connect: nothing,
    now,
  };
}

/** Live prices, already started: the feed gathers them and hands over a view at most twice a second. */
export function useLiveFeed(feed: LiveFeed): PriceFeed {
  const [started] = useState(() => Date.now());
  const now = useNow(started);
  const view = useSyncExternalStore(feed.subscribe, feed.get, feed.get);
  useEffect(() => {
    feed.start();
    return () => feed.stop();
  }, [feed]);
  return useMemo(
    () => ({
      markets: view.markets,
      ranking: view.ranking,
      chart: (symbol) => view.charts.get(symbol) ?? { status: "loading", points: NO_POINTS, high24h: undefined },
      openChart: feed.openChart,
      lastUpdate: view.lastUpdate,
      isStale: (symbol) => view.stale.has(symbol) || !view.markets.has(symbol),
      feedError: false,
      retry: nothing,
      connect: feed.connect,
      now,
    }),
    [view, feed, now],
  );
}
