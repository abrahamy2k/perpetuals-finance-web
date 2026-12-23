import type { DemoAccount } from "../account";
import { seededAccount } from "../seed";
import type { LiveMarketData } from "./liveMarketData";
import type { Scheduler } from "./marketData";
import { systemScheduler } from "./marketData";

/** How long a visit waits for live prices before it says they did not answer. */
export const START_TIMEOUT_MS = 6_000;

export type LiveStart = { readonly type: "ready"; readonly account: DemoAccount } | { readonly type: "failed" };

/**
 * Starts live prices once. Ready means the snapshot and a price from the socket have both arrived, so a
 * network that lets one through and blocks the other never opens a demo that would freeze; the account is
 * placed around the prices of that moment. Any error, an answer that cannot be read, a missing example
 * market or `START_TIMEOUT_MS` without both is a failure, and the client is stopped. It calls back once, and
 * the function it returns gives up.
 */
export function startLive(data: LiveMarketData, onResult: (result: LiveStart) => void, scheduler: Scheduler = systemScheduler): () => void {
  let settled = false;
  const finish = (result: LiveStart | undefined) => {
    if (settled) return;
    settled = true;
    scheduler.clearTimeout(timer);
    unsubscribe();
    if (result?.type !== "ready") data.stop();
    if (result) onResult(result);
  };
  const unsubscribe = data.subscribe((event) => {
    if (event.type === "error") finish({ type: "failed" });
    if (event.type !== "connection") return;
    if (event.state === "closed") finish({ type: "failed" });
    if (event.state === "delivering") {
      const account = seededAccount((symbol) => data.market(symbol), "calm");
      finish(account ? { type: "ready", account } : { type: "failed" });
    }
  });
  const timer = scheduler.setTimeout(() => finish({ type: "failed" }), START_TIMEOUT_MS);
  data.start();
  return () => finish(undefined);
}
