"use client";

import { useEffect, useMemo, useState } from "react";
import type { Decimal } from "@/core/decimal";
import { ONE } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES, SPEC_DEMO_MARKETS } from "@/core/demoData";
import type { LiveMarket } from "@/core/live";
import { createMarketData } from "@/core/live";
import type { AccountSummary, PositionSnapshot } from "@/core/position";
import { accountSummary, snapshot } from "@/core/position";
import type { Position } from "@/core/types";

/** Seed of the scripted demo session: the same walk on every visit, in tests and in recordings. */
export const DEMO_SEED = 7n;

/**
 * The web demo steps the walk every 3 s (PM ruling, 20 Dec 2026). The shared step (up to 15 basis
 * points) stays as it is; at 1 s a 0.10% drift arrived within seconds, so most reviews opened on
 * "Accept new price". At 3 s a normal review passes and a long wait still asks.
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

export interface DemoSession {
  readonly markets: ReadonlyMap<string, LiveMarket>;
  readonly account: AccountSummary;
  /** Every open position valued at its market's current mark. */
  readonly snapshots: readonly PositionSnapshot[];
}

/** The scripted demo: the deterministic walk over the §7 markets, and the demo account valued at its marks. `available` moves when a send goes through; `positions` is the account as it stands in this visit. */
export function useDemoSession(available: Decimal = DEMO_AVAILABLE, positions: readonly Position[] = DEMO_POSITIONS): DemoSession {
  const [markets, setMarkets] = useState<ReadonlyMap<string, LiveMarket>>(() => {
    const data = createMarketData({ source: "demo", seed: DEMO_SEED });
    return new Map(data.markets().map((m) => [m.symbol, m]));
  });

  useEffect(() => {
    const data = createMarketData({ source: "demo", seed: DEMO_SEED, stepEveryMs: DEMO_STEP_MS });
    const stop = data.subscribe((event) => {
      if (event.type !== "price") return;
      setMarkets((current) => {
        const next = new Map(current);
        next.set(event.market.symbol, { ...event.market, change24h: walkedChange(event.market) });
        return next;
      });
    });
    data.start();
    return () => {
      stop();
      data.stop();
    };
  }, []);

  const snapshots = useMemo(
    () =>
      positions.flatMap((position) => {
        const mark = markets.get(position.marketSymbol)?.price;
        return mark === undefined ? [] : [snapshot(position, mark, DEMO_RULES)];
      }),
    [markets, positions],
  );
  const account = useMemo(() => accountSummary(available, snapshots), [available, snapshots]);

  return { markets, account, snapshots };
}
