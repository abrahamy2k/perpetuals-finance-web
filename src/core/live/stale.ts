/**
 * Per market freshness (live-data.md §7). A market whose last valid mark is 10 s old or more is
 * Stale: its last reading stays, writes stop. The first valid mark after that restores it and
 * hands back the gap for the liquidation check.
 */

export const STALE_AFTER_MS = 10_000;

export interface Freshness {
  readonly lastMarkAt: number;
  /** Time of the last valid mark before the market went Stale; undefined while live. */
  readonly staleSince: number | undefined;
}

export function fresh(at: number): Freshness {
  return { lastMarkAt: at, staleSince: undefined };
}

export function isStale(freshness: Freshness): boolean {
  return freshness.staleSince !== undefined;
}

/** Time passes: the market turns Stale when its last mark is 10 s old. */
export function age(freshness: Freshness, now: number): Freshness {
  if (freshness.staleSince !== undefined || now - freshness.lastMarkAt < STALE_AFTER_MS) return freshness;
  return { ...freshness, staleSince: freshness.lastMarkAt };
}

/** A valid mark arrives. `restoredFrom` is the start of the gap when it ends one. */
export function markArrived(freshness: Freshness, at: number): { freshness: Freshness; restoredFrom: number | undefined } {
  return { freshness: fresh(at), restoredFrom: freshness.staleSince };
}

/** The socket closed: every market is Stale from its last mark at once, with no 10 s wait. */
export function connectionLost(freshness: Freshness): Freshness {
  return freshness.staleSince !== undefined ? freshness : { ...freshness, staleSince: freshness.lastMarkAt };
}
