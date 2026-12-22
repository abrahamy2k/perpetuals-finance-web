import { describe, expect, it } from "vitest";
import { signedPercent } from "@/core/format";
import type { ChartReading } from "./chartTouch";
import { changeAt, createChartTouch, indexAfterKey, indexAt, nearestIndex, pointTime } from "./chartTouch";
import type { PricePoint } from "./priceHistory";

const points: PricePoint[] = [0, 10, 20, 35, 100].map((t, i) => ({ t, p: 100 + i }));

describe("the point under the finger", () => {
  it("is always a real one, the nearest in time", () => {
    expect([-5, 0, 4, 5, 6, 27, 28, 67, 68, 100, 900].map((t) => nearestIndex(points, t))).toEqual([0, 0, 0, 0, 1, 2, 3, 3, 4, 4, 4]);
  });

  it("follows the plot from edge to edge, and stays on it outside", () => {
    expect([-1, 0, 0.21, 0.5, 1, 3].map((x) => indexAt(points, x))).toEqual([0, 0, 2, 3, 4, 4]);
  });

  it("holds for one point and for none", () => {
    expect(nearestIndex(points.slice(0, 1), 50)).toBe(0);
    expect(indexAt([], 0.5)).toBe(0);
  });
});

describe("the keys", () => {
  it("move one point, ten with Shift, to the ends, and stop there", () => {
    expect(indexAfterKey("ArrowLeft", false, 30, 62)).toBe(29);
    expect(indexAfterKey("ArrowRight", false, 30, 62)).toBe(31);
    expect(indexAfterKey("ArrowLeft", true, 30, 62)).toBe(20);
    expect(indexAfterKey("ArrowLeft", true, 4, 62)).toBe(0);
    expect(indexAfterKey("ArrowRight", true, 58, 62)).toBe(61);
    expect(indexAfterKey("Home", false, 30, 62)).toBe(0);
    expect(indexAfterKey("End", false, 30, 62)).toBe(61);
    expect(indexAfterKey("ArrowUp", false, 30, 62)).toBeUndefined();
    expect(indexAfterKey("Tab", false, 30, 62)).toBeUndefined();
  });
});

describe("the time of a point", () => {
  const now = new Date(2026, 11, 22, 14, 32, 7).getTime();

  it("is the clock time, with seconds where points share a minute", () => {
    expect(pointTime(now, now, "1h")).toBe("14:32");
    expect(pointTime(now, now, "1m")).toBe("14:32:07");
    expect(pointTime(new Date(2026, 11, 22, 0, 5).getTime(), now, "1d")).toBe("00:05");
  });

  it("says Yesterday across midnight, in every range", () => {
    expect(pointTime(new Date(2026, 11, 21, 18, 5).getTime(), now, "1d")).toBe("Yesterday 18:05");
    const night = new Date(2026, 11, 22, 0, 10).getTime();
    expect(pointTime(night - 20 * 60_000, night, "1h")).toBe("Yesterday 23:50");
  });
});

describe("the reading", () => {
  const reading = (index: number): ChartReading => ({ index, point: points[index]!, start: 100, time: "14:32" });

  it("gives the change from the start of the range", () => {
    expect(signedPercent(changeAt(reading(3))!)).toBe("+3.00%");
    expect(changeAt({ ...reading(3), start: 0 })).toBeUndefined();
  });

  it("tells its listeners once a point, and keeps the last one to fade out", () => {
    const touch = createChartTouch();
    let calls = 0;
    const stop = touch.subscribe(() => {
      calls += 1;
    });
    touch.end();
    expect(calls).toBe(0);
    touch.show(reading(2));
    touch.show(reading(2));
    expect(calls).toBe(1);
    touch.end();
    expect(calls).toBe(2);
    expect(touch.get()).toEqual({ on: false, reading: reading(2) });
    stop();
    touch.show(reading(1));
    expect(calls).toBe(2);
  });
});
