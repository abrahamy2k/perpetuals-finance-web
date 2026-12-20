import { SeededGenerator } from "@/core/seededGenerator";

/** One point of a chart: time in ms and price. Numbers, since a chart draws and never settles money. */
export interface PricePoint {
  readonly t: number;
  readonly p: number;
}

export const MINUTE = 60_000;
const DAY_MINUTES = 1440;

function hash(text: string): bigint {
  let h = 1469598103934665603n;
  for (const ch of text) h = ((h ^ BigInt(ch.charCodeAt(0))) * 1099511628211n) & 0xffffffffffffffffn;
  return h;
}

/**
 * The 24 hours before the visit, one point a minute, for the demo charts: a seeded bridge from the
 * price a day ago (the opening price over one plus the 24h change) to the opening price, so the chart
 * agrees with the change shown beside it. Scripted demo data, like the walk that follows it.
 */
export function backfill(symbol: string, opening: number, change24h: number, now: number, seed = 7n): PricePoint[] {
  const generator = new SeededGenerator(seed ^ hash(symbol));
  const start = opening / (1 + change24h);
  const steps: number[] = [0];
  for (let k = 1; k <= DAY_MINUTES; k += 1) {
    const u = Number(generator.next() % 2001n) / 1000 - 1;
    steps.push((steps[k - 1] ?? 0) + u);
  }
  const end = steps[DAY_MINUTES] ?? 0;
  const drift = Math.log(opening / start);
  const sigma = 0.0009;
  return steps.map((w, k) => ({
    t: now - (DAY_MINUTES - k) * MINUTE,
    p: k === DAY_MINUTES ? opening : start * Math.exp((drift * k) / DAY_MINUTES + sigma * (w - (end * k) / DAY_MINUTES)),
  }));
}

export type ChartRange = "1m" | "15m" | "1h" | "4h" | "1d";
export const CHART_RANGES: readonly ChartRange[] = ["1m", "15m", "1h", "4h", "1d"];
const RANGE_MS: Record<ChartRange, number> = { "1m": MINUTE, "15m": 15 * MINUTE, "1h": 60 * MINUTE, "4h": 240 * MINUTE, "1d": DAY_MINUTES * MINUTE };

/** The points inside a range, ending now; the last point before the window opens anchors its left edge. */
export function inRange(points: readonly PricePoint[], range: ChartRange, now: number): PricePoint[] {
  const from = now - RANGE_MS[range];
  const firstInside = points.findIndex((point) => point.t >= from);
  if (firstInside < 0) return points.slice(-2);
  return points.slice(Math.max(0, firstInside - 1));
}

/** Appends a point and drops what fell out of the 24 hour window, so a long visit stays the same size. */
export function appendPoint(points: readonly PricePoint[], point: PricePoint): PricePoint[] {
  const from = point.t - DAY_MINUTES * MINUTE;
  let first = 0;
  while (first < points.length - 1 && (points[first + 1]?.t ?? 0) <= from) first += 1;
  return [...points.slice(first), point];
}
