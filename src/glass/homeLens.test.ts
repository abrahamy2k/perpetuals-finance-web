import { describe, expect, it } from "vitest";
import { buildLens, LENS, lightMap, paintLens } from "./homeLens";

const BLACK = [0, 0, 0] as const;
/** A light that grows from left to right, red alone. */
const ramp = lightMap(100, 10, Array.from({ length: 100 * 10 * 4 }, (_, i) => (i % 4 === 0 ? ((i / 4) % 100) : i % 4 === 3 ? 255 : 0)), BLACK);
const lens = buildLens(180, 88, 1);
const looksAt = (x: number, y: number) => [...lens.looks.slice((y * lens.columns + x) * 6, (y * lens.columns + x) * 6 + 6)];

describe("the lens of Home's cards", () => {
  it("looks straight through at its middle", () => {
    const [redX = 0, redY = 0, greenX = 0, , blueX = 0] = looksAt(90, 44);
    expect(Math.abs(redX - 90.5)).toBeLessThan(0.5);
    expect(Math.abs(redY - 44.5)).toBeLessThan(0.5);
    expect(greenX).toBeCloseTo(redX, 1);
    expect(blueX).toBeCloseTo(redX, 1);
  });

  it("looks past itself at the edge, red further than blue", () => {
    const [redX = 0, , greenX = 0, , blueX = 0] = looksAt(179, 44);
    expect(greenX).toBeGreaterThan(180 + LENS.bend * 0.9);
    expect(redX).toBeGreaterThan(greenX + 30);
    expect(blueX).toBeLessThan(greenX - 30);
    const [left = 0] = looksAt(0, 44);
    expect(left).toBeLessThan(-LENS.bend);
  });

  it("gathers more light at the edge than in the middle", () => {
    expect(lens.gathers[44 * lens.columns + 90]).toBeCloseTo(LENS.middle, 2);
    expect(lens.gathers[44 * lens.columns + 179]).toBeGreaterThan(LENS.edge * 0.9);
  });

  it("shows something else when the card moves over the light, on either side", () => {
    const paint = (x: number) => {
      const out = new Uint8ClampedArray(lens.columns * lens.rows * 4);
      paintLens(lens, ramp, { x: -x, y: 0, width: 1000, height: 1000 }, BLACK, out);
      return out[(44 * lens.columns + 90) * 4] ?? 0;
    };
    expect(paint(400)).toBeGreaterThan(paint(100) + 20);
  });

  it("always has light to bend: past an edge the picture folds back", () => {
    const out = new Uint8ClampedArray(lens.columns * lens.rows * 4);
    paintLens(lens, ramp, { x: 5000, y: 5000, width: 1000, height: 1000 }, BLACK, out);
    expect([...out].every((value) => Number.isFinite(value))).toBe(true);
    expect(out[3]).toBe(255);
  });
});
