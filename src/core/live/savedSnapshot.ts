import type { LiveMarket } from "./markets";
import { listedMarkets } from "./markets";
import { parseMetaAndAssetCtxs } from "./venue";
import saved from "./saved/snapshot-2026-12-22.json";

/**
 * One real answer of the venue, saved on 22 December 2026 and cut to the demo's markets. It goes through the
 * same parser and the same rules as a live answer, so example prices and live prices never read by two rules.
 */
export const SAVED_AT = saved.readAt;

/** The day of the saved prices, as the copy names it. */
export const SAVED_DAY = "22 December 2026";

export function savedMarkets(): LiveMarket[] {
  return listedMarkets(parseMetaAndAssetCtxs(saved.answer));
}
