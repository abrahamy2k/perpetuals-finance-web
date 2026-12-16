/**
 * Reconnect delays (live-data.md §7): 1, 2, 4, 8 and 16 seconds, then every 30 seconds.
 * Far below the venue's limit of 30 new connections per minute per IP.
 */
const STEPS_MS = [1_000, 2_000, 4_000, 8_000, 16_000] as const;
export const BACKOFF_CEILING_MS = 30_000;

/** Delay before reconnect attempt `attempt`, counted from 1. */
export function reconnectDelay(attempt: number): number {
  if (!Number.isInteger(attempt) || attempt < 1) throw new Error(`Not an attempt number: ${attempt}`);
  return STEPS_MS[attempt - 1] ?? BACKOFF_CEILING_MS;
}
