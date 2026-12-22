import { coinMark, isCoinTicker } from "../coinIcons";
import { DEMO_RULES, DEMO_SOL_STATS, SPEC_DEMO_MARKETS } from "../demoData";
import { DemoPriceWalk } from "../priceWalk";
import type { Market } from "../types";
import { savedMarkets } from "./savedSnapshot";
import type { FeedState, MarketData, MarketDataListener, Scheduler } from "./marketData";
import { systemScheduler } from "./marketData";
import type { LiveMarket } from "./markets";

/**
 * Scripted market data: the deterministic walk over a set of markets, either the saved answer of the venue
 * (example prices, with the venue's limits and rules) or the fixed demo table (tests). Same interface as
 * `LiveMarketData`, and never mixed with it: a session keeps the source it started with. Prices never go
 * Stale here, so writes are always allowed.
 */

function demoMarket(market: Market, order: number): LiveMarket {
  if (!isCoinTicker(market.baseAsset)) throw new Error(`No coin for ${market.baseAsset}`);
  return {
    symbol: market.symbol,
    baseAsset: market.baseAsset,
    name: market.name,
    price: market.price,
    change24h: market.change24h,
    maxLeverage: market.maxLeverage,
    tiers: [],
    rules: DEMO_RULES,
    mark: coinMark(market.baseAsset),
    stats:
      market.symbol === "SOL-USD"
        ? {
            fundingRatePerHour: DEMO_SOL_STATS.fundingRatePerHour,
            openInterest: DEMO_SOL_STATS.openInterest,
            volume24h: DEMO_SOL_STATS.volume24h,
          }
        : { fundingRatePerHour: undefined, openInterest: undefined, volume24h: undefined },
    order,
  };
}

/** The fixed demo table, with its own invented limits and rules. */
export function tableMarkets(): LiveMarket[] {
  return SPEC_DEMO_MARKETS.map(demoMarket);
}

export class DemoMarketData implements MarketData {
  private readonly listeners = new Set<MarketDataListener>();
  private readonly current = new Map<string, LiveMarket>();
  private readonly walk: DemoPriceWalk;
  private timer: unknown;
  private running = false;

  constructor(
    seed: bigint,
    private readonly scheduler: Scheduler = systemScheduler,
    private readonly stepEveryMs = 1_000,
    readonly source: "saved" | "demo" = "demo",
  ) {
    const markets = source === "saved" ? savedMarkets() : tableMarkets();
    for (const market of markets) this.current.set(market.symbol, market);
    this.walk = new DemoPriceWalk(markets, seed);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    for (const listener of this.listeners) listener({ type: "markets", markets: this.markets() });
    this.schedule();
  }

  stop(): void {
    this.running = false;
    if (this.timer !== undefined) this.scheduler.clearTimeout(this.timer);
    this.timer = undefined;
  }

  subscribe(listener: MarketDataListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  markets(): readonly LiveMarket[] {
    return [...this.current.values()].sort((a, b) => a.order - b.order);
  }

  market(symbol: string): LiveMarket | undefined {
    return this.current.get(symbol);
  }

  state(symbol: string): FeedState {
    return this.current.has(symbol) ? "live" : "stale";
  }

  canWrite(symbol: string): boolean {
    return this.current.has(symbol);
  }

  canFill(symbol: string): boolean {
    return this.current.has(symbol);
  }

  private schedule(): void {
    this.timer = this.scheduler.setTimeout(() => {
      if (!this.running) return;
      const at = this.scheduler.now();
      for (const tick of this.walk.next()) {
        const market = this.current.get(tick.symbol);
        if (market === undefined) continue;
        const moved = { ...market, price: tick.price };
        this.current.set(tick.symbol, moved);
        for (const listener of this.listeners) listener({ type: "price", market: moved, at });
      }
      this.schedule();
    }, this.stepEveryMs);
  }
}
