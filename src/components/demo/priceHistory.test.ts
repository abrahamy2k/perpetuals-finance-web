import { describe, expect, it } from "vitest";
import { backfill, inRange } from "./priceHistory";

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
});
