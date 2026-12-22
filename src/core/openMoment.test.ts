import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { OPEN_MOMENT, eased, openTimeline, timeFor } from "./openMoment";

const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");
const at = (distance: string) => openTimeline(exact(distance));

describe("the moment a position opens", () => {
  it("Safe, 17.9%: clears both thresholds, then lands", () => {
    expect(at("0.179")).toEqual({
      to: 0.895,
      delayMs: 100,
      drawMs: 536,
      crossings: [
        { threshold: "2", atMs: 250 },
        { threshold: "5", atMs: 316 },
      ],
      landAtMs: 567,
      followAtMs: 667,
      endMs: 867,
    });
  });

  it("Caution, 2.5%: clears 2% only", () => {
    expect(at("0.025")).toMatchObject({ drawMs: 213, crossings: [{ threshold: "2", atMs: 233 }], landAtMs: 286, endMs: 586 });
  });

  it("Danger, 1.2%: clears nothing and lands at once", () => {
    expect(at("0.012")).toMatchObject({ drawMs: 185, crossings: [], landAtMs: 261, endMs: 561 });
  });

  it("does not clear a threshold it only reaches", () => {
    expect(at("0.02").crossings).toEqual([]);
    expect(at("0.05").crossings.map((crossing) => crossing.threshold)).toEqual(["2"]);
  });

  it("pins past 20%, so no opening takes longer than 910 ms", () => {
    expect(at("0.45")).toEqual(at("0.2"));
    expect(at("0.45").to).toBe(1);
    expect(at("0.45").endMs).toBeLessThanOrEqual(910);
  });

  it("holds at zero", () => {
    expect(at("0")).toMatchObject({ to: 0, drawMs: 160, crossings: [] });
  });

  it("keeps its order at every distance: each tick, then the figure, then the rest", () => {
    for (let tenth = 1; tenth <= 250; tenth += 1) {
      const line = at((tenth / 1000).toString());
      const instants = [line.delayMs, ...line.crossings.map((crossing) => crossing.atMs), line.landAtMs, line.followAtMs, line.endMs];
      expect(instants, `${tenth / 10}%`).toEqual(instants.toSorted((a, b) => a - b));
      expect(line.landAtMs).toBeLessThanOrEqual(line.delayMs + line.drawMs);
    }
  });

  it("reads the curve both ways", () => {
    const { drawCurve } = OPEN_MOMENT;
    expect(eased(drawCurve, 0.5)).toBeCloseTo(0.517, 3);
    for (const progress of [0.1, 0.4, 0.985]) expect(eased(drawCurve, timeFor(drawCurve, progress))).toBeCloseTo(progress, 6);
  });

  it("is what the CSS draws", () => {
    const { drawCurve, landMs, followMs, tickMs } = OPEN_MOMENT;
    expect(css).toContain(`--ease-in-out-cubic: cubic-bezier(${drawCurve.join(", ")})`);
    expect(css).toContain(`animation: demo-open-tick ${tickMs}ms`);
    expect(css).toContain(`animation: demo-fade-in ${landMs}ms var(--ease-out-quart) var(--open-land)`);
    expect(css).toContain(`animation: demo-fade-in ${followMs}ms ease-out var(--open-follow)`);
  });
});
