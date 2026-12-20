/**
 * How the price feed behaves in this visit. `live` is the scripted walk. The others exist for review:
 * `stale` stops after the first steps so markets go Stale; `error` never connects; `frozen` holds every
 * market at its flows.md §7 price, so screenshots show the agreed figures (?feed=frozen).
 */
export type FeedMode = "live" | "stale" | "error" | "frozen";

export function isFeedMode(value: string | undefined): value is FeedMode {
  return value === "live" || value === "stale" || value === "error" || value === "frozen";
}

/** One scripted mark for a frozen capture: `?move=SOL-USD:188.00` sets SOL to $188.00 after `afterMs`. */
export interface ScriptedMove {
  readonly symbol: string;
  readonly price: string;
  readonly afterMs: number;
}

export function parseMove(value: string | undefined, afterMs = 6_000): ScriptedMove | undefined {
  const match = value?.match(/^([A-Z0-9]+-USD):(\d+(?:\.\d+)?)$/);
  return match?.[1] && match[2] ? { symbol: match[1], price: match[2], afterMs } : undefined;
}
