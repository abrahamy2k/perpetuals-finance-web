"use client";

import { useEffect, useMemo, useState } from "react";
import type { Decimal } from "@/core/decimal";
import { ONE, ZERO, exact } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES, SPEC_DEMO_MARKETS } from "@/core/demoData";
import type { LiveMarket } from "@/core/live";
import { createMarketData } from "@/core/live";
import type { AccountSummary, PositionSnapshot } from "@/core/position";
import { accountSummary, snapshot } from "@/core/position";
import type { Position } from "@/core/types";
import type { FeedMode, ScriptedMove } from "./feedMode";
import type { PricePoint } from "./priceHistory";
import { appendPoint, backfill } from "./priceHistory";

/** Seed of the scripted demo session: the same walk on every visit, in tests and in recordings. */
export const DEMO_SEED = 7n;

/**
 * The web demo steps the walk every 3 s (PM ruling, 20 Dec 2026). The shared step (up to 15 basis
 * points) stays as it is. Together with the 0.50% Price moved threshold, a normal review passes and a
 * long wait still asks for the new price.
 */
export const DEMO_STEP_MS = 3_000;

const OPENING: ReadonlyMap<string, Decimal> = new Map(SPEC_DEMO_MARKETS.map((m) => [m.symbol, m.price]));

/**
 * 24h change kept consistent with the walk: the §7 change applies to the opening price, and the
 * walk's move since then compounds on it, so the figure never contradicts the price beside it.
 */
function walkedChange(market: LiveMarket): Decimal | undefined {
  const opening = OPENING.get(market.symbol);
  const base = SPEC_DEMO_MARKETS.find((m) => m.symbol === market.symbol)?.change24h;
  if (opening === undefined || base === undefined || opening.isZero()) return market.change24h;
  return ONE.plus(base).times(market.price.dividedBy(opening)).minus(ONE);
}

/** Ten seconds without a valid mark makes a market Stale (flows.md §7). */
export const STALE_AFTER_MS = 10_000;

export type { FeedMode } from "./feedMode";


export interface DemoSession {
  readonly markets: ReadonlyMap<string, LiveMarket>;
  readonly account: AccountSummary;
  /** Every open position valued at its market's current mark. */
  readonly snapshots: readonly PositionSnapshot[];
  /** Chart points per market: the seeded day before the visit, then every mark of the visit. */
  readonly history: ReadonlyMap<string, readonly PricePoint[]>;
  /** When each market last had a mark, and whether that makes it Stale now. */
  readonly lastUpdate: ReadonlyMap<string, number>;
  readonly isStale: (symbol: string) => boolean;
  /** The feed never connected (error mode) until Try again. */
  readonly feedError: boolean;
  readonly retry: () => void;
  readonly now: number;
}

/** The scripted demo: the deterministic walk over the §7 markets, and the demo account valued at its marks. `available` moves when a send goes through; `positions` is the account as it stands in this visit. */
export function useDemoSession(
  available: Decimal = DEMO_AVAILABLE,
  positions: readonly Position[] = DEMO_POSITIONS,
  feed: FeedMode = "walk",
  move?: ScriptedMove,
  reserved: Decimal = ZERO,
  held: Decimal = ZERO,
): DemoSession {
  const [mode, setMode] = useState<FeedMode>(feed);
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  const [history, setHistory] = useState<ReadonlyMap<string, readonly PricePoint[]>>(
    () =>
      new Map(
        SPEC_DEMO_MARKETS.map((m) => [m.symbol, backfill(m.symbol, m.price.toNumber(), m.change24h.toNumber(), started)] as const),
      ),
  );
  const [lastUpdate, setLastUpdate] = useState<ReadonlyMap<string, number>>(
    () => new Map(mode === "error" ? [] : SPEC_DEMO_MARKETS.map((m) => [m.symbol, started] as const)),
  );
  const [markets, setMarkets] = useState<ReadonlyMap<string, LiveMarket>>(() => {
    const data = createMarketData({ source: "demo", seed: DEMO_SEED });
    return new Map(data.markets().map((m) => [m.symbol, m]));
  });

  // A clock for Stale (10 s without a mark) and for "Last updated".
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  // Frozen: no walk. A scripted move, if any, lands once, as a Price moved capture needs.
  useEffect(() => {
    if (mode !== "frozen" || !move) return undefined;
    const timer = window.setTimeout(() => {
      const at = Date.now();
      setMarkets((current) => {
        const market = current.get(move.symbol);
        if (!market) return current;
        const moved = { ...market, price: exact(move.price) };
        return new Map(current).set(move.symbol, { ...moved, change24h: walkedChange(moved) });
      });
      setHistory((current) => new Map(current).set(move.symbol, appendPoint(current.get(move.symbol) ?? [], { t: at, p: Number(move.price) })));
    }, move.afterMs);
    return () => window.clearTimeout(timer);
  }, [mode, move]);

  useEffect(() => {
    if (mode === "error" || mode === "frozen") return undefined;
    const data = createMarketData({ source: "demo", seed: DEMO_SEED, stepEveryMs: DEMO_STEP_MS });
    let steps = 0;
    const stop = data.subscribe((event) => {
      if (event.type !== "price") return;
      // In stale mode the feed goes quiet after the first steps, so every market goes Stale 10 s later.
      if (mode === "stale" && (steps += 1) > SPEC_DEMO_MARKETS.length * 2) return;
      const at = Date.now();
      const market = { ...event.market, change24h: walkedChange(event.market) };
      setMarkets((current) => new Map(current).set(market.symbol, market));
      setLastUpdate((current) => new Map(current).set(market.symbol, at));
      setHistory((current) => new Map(current).set(market.symbol, appendPoint(current.get(market.symbol) ?? [], { t: at, p: market.price.toNumber() })));
    });
    data.start();
    return () => {
      stop();
      data.stop();
    };
  }, [mode]);

  const snapshots = useMemo(
    () =>
      positions.flatMap((position) => {
        const mark = markets.get(position.marketSymbol)?.price;
        return mark === undefined ? [] : [snapshot(position, mark, DEMO_RULES)];
      }),
    [markets, positions],
  );
  const account = useMemo(() => accountSummary(available, snapshots, reserved, held), [available, snapshots, reserved, held]);

  const isStale = (symbol: string) => {
    if (mode === "frozen") return false;
    const at = lastUpdate.get(symbol);
    return at === undefined || now - at > STALE_AFTER_MS;
  };

  return {
    markets,
    account,
    snapshots,
    history,
    lastUpdate,
    isStale,
    feedError: mode === "error",
    retry: () => setMode("walk"),
    now,
  };
}
