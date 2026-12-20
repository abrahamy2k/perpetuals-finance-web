/**
 * How the price feed behaves in this visit. `live` is the scripted walk. `stale` and `error` exist for
 * review (?feed=): `stale` stops after the first steps so markets go Stale; `error` never connects.
 */
export type FeedMode = "live" | "stale" | "error";

export function isFeedMode(value: string | undefined): value is FeedMode {
  return value === "live" || value === "stale" || value === "error";
}
