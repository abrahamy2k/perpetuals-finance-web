/**
 * How the price feed behaves in this visit. `walk` is the scripted demo walk (the default; no venue data). The others exist for review:
 * `stale` stops after the first steps so markets go Stale; `error` never connects; `frozen` holds every
 * market at its opening price, so screenshots always show the same figures (?feed=frozen).
 */
export type FeedMode = "walk" | "stale" | "error" | "frozen";

export function isFeedMode(value: string | undefined): value is FeedMode {
  return value === "walk" || value === "stale" || value === "error" || value === "frozen";
}

/**
 * Where a visit's prices come from. Every visitor gets `live`. `?prices=snapshot` shows the prices saved on
 * 22 December 2026 (captures) and `?prices=table` the fixed table of the tests.
 */
export type Prices = "live" | "saved" | "table";

/** The review parameters. A link with one of them keeps the fixed table, unless `prices=` says otherwise. */
const REVIEW_PARAMETERS = ["feed", "move", "moveAfter", "order", "close", "margin", "send", "add", "resolve", "resolveAfter", "while-away"] as const;

export function pricesFor(params: Readonly<Record<string, string | readonly string[] | undefined>>): Prices {
  if (params.prices === "snapshot") return "saved";
  if (params.prices === "table") return "table";
  return REVIEW_PARAMETERS.some((name) => name in params) ? "table" : "live";
}

/**
 * Every visit opens on the splash. A review link that names a state opens straight on that state, so captures
 * and checks do not wait; `splash=1` shows it there too.
 */
export function showsSplash(params: Readonly<Record<string, string | readonly string[] | undefined>>): boolean {
  return params.splash === "1" || !REVIEW_PARAMETERS.some((name) => name in params);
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

/** `?moveAfter=` in whole seconds, 0 to 60; anything else keeps the default delay. */
export function parseMoveAfter(value: string | undefined): number | undefined {
  if (value === undefined || !/^\d{1,2}$/.test(value)) return undefined;
  const seconds = Number(value);
  return seconds <= 60 ? seconds * 1000 : undefined;
}

/** How an unknown write clears in the demo; `stuck` never clears. */
export type PendingResolve = "filled" | "rejected" | "notSent" | "stuck";

export function isPendingResolve(value: string | undefined): value is PendingResolve {
  return value === "filled" || value === "rejected" || value === "notSent" || value === "stuck";
}
