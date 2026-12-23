import { describe, expect, it } from "vitest";
import type { Screen } from "./screens";
import { HOME, before, depthOf, plain, stepsBack } from "./screens";

const market: Screen = { name: "market", symbol: "SOL-USD", back: "markets" };
const ticket: Screen = { name: "ticket", symbol: "SOL-USD", direction: "long", from: market };

describe("the way back", () => {
  it("goes to the screen a screen was opened from, and to Home from a tab", () => {
    expect(before(ticket)).toBe(market);
    expect(before(market)).toEqual({ name: "markets" });
    for (const name of ["markets", "positions", "wallet"] as const) expect(before({ name })).toBe(HOME);
    expect(before(HOME)).toBeUndefined();
  });

  it("counts the steps to Home", () => {
    expect([HOME, market, ticket].map(depthOf)).toEqual([0, 2, 3]);
    expect(depthOf({ name: "position", id: "a", from: { name: "positions" } })).toBe(2);
  });

  it("takes several steps at once, and stops at Home", () => {
    expect(stepsBack(ticket, 1)).toBe(market);
    expect(stepsBack(ticket, 2)).toEqual({ name: "markets" });
    expect(stepsBack(ticket, 3)).toBe(HOME);
    expect(stepsBack(ticket, 9)).toBe(HOME);
    expect(stepsBack(HOME, 1)).toBeUndefined();
    expect(stepsBack(ticket, 0)).toBeUndefined();
  });

  it("finds Positions as it is, without the row it was opened to show", () => {
    expect(plain({ name: "positions", arriving: "a", focus: "orders" })).toEqual({ name: "positions" });
    expect(plain(ticket)).toBe(ticket);
  });
});
