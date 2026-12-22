import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { DEMO_POSITIONS, DEMO_RULES } from "./demoData";
import { snapshot } from "./position";
import type { HeldRow } from "./positionRows";
import { heldRows, sameRows } from "./positionRows";

const [sol, eth, doge] = DEMO_POSITIONS;
if (!sol || !eth || !doge) throw new Error("demo positions");
const at = (mark: string, position = doge) => snapshot(position, exact(mark), DEMO_RULES);
const states = (rows: readonly HeldRow[]) => rows.map((row) => row.state);

describe("held rows", () => {
  it("puts the riskiest first: by state, then by distance", () => {
    const rows = heldRows([], [at("187.01", sol), at("3790.12", eth), at("0.2214")]);
    expect(rows.map((row) => row.id)).toEqual([doge.id, eth.id, sol.id]);
    expect(states(rows)).toEqual(["caution", "safe", "safe"]);
  });

  it("takes a worse state at once and gives it up only past the band", () => {
    let rows = heldRows([], [at("0.2235")]);
    expect(states(rows)).toEqual(["safe"]);
    const seen: string[] = [];
    // 4.9%, 5.2%, 4.9%, 5.4%, 5.6% to liquidation.
    for (const mark of ["0.2227", "0.2234", "0.2227", "0.2239", "0.2244"]) {
      rows = heldRows(rows, [at(mark)]);
      seen.push(...states(rows));
    }
    expect(seen).toEqual(["caution", "caution", "caution", "caution", "safe"]);
  });

  it("holds through the band of the buffer too, far from liquidation", () => {
    // SOL has lost half of what it can lose at $164.62, and 80% at $153.95: 49%, 52%, 54.9%, 55.1% left.
    let rows = heldRows([], [at("164.30", sol)]);
    const seen: string[] = [];
    for (const mark of ["165.40", "166.36", "166.44"]) {
      rows = heldRows(rows, [at(mark, sol)]);
      seen.push(...states(rows));
    }
    expect(seen).toEqual(["caution", "caution", "safe"]);
    // 19%, 22%, 24.9%, 25.1% left.
    rows = heldRows([], [at("153.60", sol)]);
    expect(states(rows)).toEqual(["danger"]);
    seen.length = 0;
    for (const mark of ["154.70", "155.69", "155.77"]) {
      rows = heldRows(rows, [at(mark, sol)]);
      seen.push(...states(rows));
    }
    expect(seen).toEqual(["danger", "danger", "caution"]);
  });

  it("reads the state fresh once margin is added", () => {
    const rows = heldRows([], [at("0.2227")]);
    expect(states(heldRows(rows, [at("0.2235")]))).toEqual(["caution"]);
    expect(states(heldRows(rows, [at("0.2235", { ...doge, margin: doge.margin.plus(1) })]))).toEqual(["safe"]);
  });

  it("knows when nothing would be drawn differently", () => {
    const rows = heldRows([], [at("0.2227")]);
    expect(sameRows(rows, heldRows(rows, [at("0.2228")]))).toBe(true);
    expect(sameRows(rows, heldRows(rows, [at("0.2260")]))).toBe(false);
    expect(sameRows(rows, [])).toBe(false);
  });
});
