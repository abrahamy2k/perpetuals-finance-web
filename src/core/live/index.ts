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
export * from "./savedSnapshot";
export * from "./stale";
export * from "./start";
export * from "./venue";

export type SessionMode =
  /** `stepEveryMs`: how often the walk steps (1 s by default). The step size itself is shared and fixed. */
  | { readonly source: "saved" | "demo"; readonly seed: bigint; readonly stepEveryMs?: number }
  | { readonly source: "live"; readonly transport?: LiveTransport };

/** One source per session, chosen once: live prices and scripted ones are never mixed. */
export function createMarketData(mode: SessionMode, scheduler: Scheduler = systemScheduler): MarketData {
  return mode.source === "live"
    ? new LiveMarketData(mode.transport ?? browserTransport(), scheduler)
    : new DemoMarketData(mode.seed, scheduler, mode.stepEveryMs, mode.source);
}
