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

/**
 * How much time one point of a range stands for: a candle of the venue. The one minute range has none, it
 * shows every price.
 */
const CANDLE_MS: Record<ChartRange, number | undefined> = { "1m": undefined, "15m": MINUTE, "1h": MINUTE, "4h": 5 * MINUTE, "1d": 5 * MINUTE };

/**
 * One point a candle, its last price. The newest price is the candle that is still open: it moves the end
 * of the line instead of adding a point beside it, which would draw every new price as a vertical jump. While
 * that candle is less than half as wide as the others, it takes the place of the one before.
 */
export function byCandle(points: readonly PricePoint[], candle: number): PricePoint[] {
  // A close belongs to the candle it ends, so a candle is (start, end].
  const candleOf = (point: PricePoint) => Math.ceil(point.t / candle);
  const kept: PricePoint[] = [];
  for (const point of points) {
    const previous = kept.at(-1);
    if (previous && candleOf(previous) === candleOf(point)) kept.pop();
    kept.push(point);
  }
  const last = kept.at(-1);
  const before = kept.at(-2);
  if (kept.length > 2 && last && before && last.t - before.t < candle / 2) kept.splice(-2, 1);
  return kept;
}

/** The points a chart has for its ranges: every price of the last minutes, and the candles of an hour and of a day. */
export interface ChartPoints {
  readonly minute: readonly PricePoint[];
  readonly hour: readonly PricePoint[];
  readonly day: readonly PricePoint[];
}

/** What a range draws. A plain list serves every range. */
export function pointsIn(points: readonly PricePoint[] | ChartPoints, range: ChartRange, now: number): PricePoint[] {
  const source = "minute" in points ? (range === "1m" ? points.minute : range === "15m" || range === "1h" ? points.hour : points.day) : points;
  const candle = CANDLE_MS[range];
  return inRange(candle === undefined ? source : byCandle(source, candle), range, now);
}

/** Appends a point and drops what fell out of the 24 hour window, so a long visit stays the same size. */
export function appendPoint(points: readonly PricePoint[], point: PricePoint): PricePoint[] {
  const from = point.t - DAY_MINUTES * MINUTE;
  let first = 0;
  while (first < points.length - 1 && (points[first + 1]?.t ?? 0) <= from) first += 1;
  return [...points.slice(first), point];
}
