import { describe, expect, it } from "vitest";
import { appendPoint, backfill, inRange } from "./priceHistory";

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
