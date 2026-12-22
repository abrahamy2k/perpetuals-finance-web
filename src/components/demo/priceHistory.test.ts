import { describe, expect, it } from "vitest";
import type { ChartRange, PricePoint } from "./priceHistory";
import { CHART_RANGES, MINUTE, appendPoint, backfill, byCandle, inRange, pointsIn } from "./priceHistory";

describe("demo price history", () => {
  const now = 1_700_000_000_000;
  const points = backfill("SOL-USD", 187.01, -0.0075, now);

  it("bridges the 24h change to the opening price", () => {
    expect(points).toHaveLength(1441);
    expect(points.at(-1)?.p).toBe(187.01);
    expect(points[0]?.p).toBeCloseTo(187.01 / (1 - 0.0075), 6);
    expect(points.at(-1)?.t).toBe(now);
    expect(points[0]?.t).toBe(now - 1440 * 60_000);
  });

  it("is the same on every visit", () => {
    expect(backfill("SOL-USD", 187.01, -0.0075, now)).toEqual(points);
    expect(backfill("ETH-USD", 3790.12, 0.009, now)[700]?.p).not.toBe(points[700]?.p);
  });

  it("keeps the range and its left anchor", () => {
    expect(inRange(points, "1h", now)).toHaveLength(62);
    expect(inRange(points, "1d", now)).toHaveLength(1441);
  });

  it("stays one day long however long the visit runs", () => {
    let kept = points;
    for (let k = 1; k <= 3000; k += 1) kept = appendPoint(kept, { t: now + k * 3_000, p: 187 });
    expect(kept.at(-1)?.t).toBe(now + 9_000_000);
    expect((kept.at(-1)?.t ?? 0) - (kept[1]?.t ?? 0)).toBeLessThanOrEqual(1440 * 60_000);
    expect(kept.length).toBeLessThan(1441 + 3000);
  });
});

describe("the end of the line", () => {
  const now = 1_700_000_000_000;
  /** A visit of `seconds` over a real minute chart, with a price every 3 s that runs away from it. */
  const visit = (seconds: number): PricePoint[] => {
    let points = backfill("SOL-USD", 187.01, -0.0075, now);
    for (let s = 3; s <= seconds; s += 3) points = appendPoint(points, { t: now + s * 1000, p: 187.01 + s / 100 });
    return points;
  };
  const candle: Partial<Record<ChartRange, number>> = { "15m": MINUTE, "1h": MINUTE, "4h": 5 * MINUTE, "1d": 5 * MINUTE };

  it("moves the open candle and never draws a new price as a jump beside it", () => {
    for (const seconds of [0, 3, 30, 57, 60, 63, 120, 123, 299, 303, 900]) {
      const points = visit(seconds);
      const at = now + seconds * 1000;
      for (const range of CHART_RANGES) {
        const drawn = pointsIn(points, range, at);
        const width = candle[range];
        expect(drawn.at(-1), `${range} ${seconds}`).toEqual(points.at(-1));
        if (width === undefined) continue;
        for (let i = 2; i < drawn.length; i += 1) {
          expect(drawn[i]!.t - drawn[i - 1]!.t, `${range} ${seconds}`).toBeGreaterThanOrEqual(i === drawn.length - 1 ? width / 2 : width / 2 - 1);
        }
      }
    }
  });

  it("keeps the last price of each candle, all of them real", () => {
    const points = [0, 20, 60, 61, 100, 120, 170, 260].map((s, i) => ({ t: s * 1000, p: i }));
    expect(byCandle(points, MINUTE).map((p) => p.p)).toEqual([0, 2, 5, 6, 7]);
    expect(byCandle(points.slice(0, 4), MINUTE).map((p) => p.p)).toEqual([0, 3]);
    expect(byCandle([], MINUTE)).toEqual([]);
  });

  it("shows every price of the last minute", () => {
    expect(pointsIn(visit(120), "1m", now + 120_000).length).toBeGreaterThanOrEqual(20);
  });

  it("reads each range from its own candles", () => {
    const one = (p: number) => [{ t: now - 1000, p }, { t: now, p }];
    const points = { minute: one(1), hour: one(2), day: one(3) };
    expect(CHART_RANGES.map((range) => pointsIn(points, range, now).at(-1)?.p)).toEqual([1, 2, 2, 3, 3]);
  });
});
