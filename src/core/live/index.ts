import { DemoMarketData } from "./demoMarketData";
import type { LiveTransport } from "./liveMarketData";
import { LiveMarketData, browserTransport } from "./liveMarketData";
import type { MarketData, Scheduler } from "./marketData";
import { systemScheduler } from "./marketData";

export * from "./backoff";
export * from "./candles";
export * from "./demoMarketData";
export * from "./liveMarketData";
export * from "./marketData";
export * from "./markets";
export * from "./stale";
export * from "./venue";

export type SessionMode =
  | { readonly source: "demo"; readonly seed: bigint }
  | { readonly source: "live"; readonly transport?: LiveTransport };

/** One source per session, chosen once: live and demo prices are never mixed. */
export function createMarketData(mode: SessionMode, scheduler: Scheduler = systemScheduler): MarketData {
  return mode.source === "demo"
    ? new DemoMarketData(mode.seed, scheduler)
    : new LiveMarketData(mode.transport ?? browserTransport(), scheduler);
}
