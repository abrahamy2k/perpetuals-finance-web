import { describe, expect, it } from "vitest";
import type { DemoAccount } from "./account";
import { applyMarks, placeLimit } from "./account";
import { limitPassedText } from "./copy";
import { exact, rounded } from "./decimal";
import { DEMO_RULES, SPEC_DEMO_MARKETS } from "./demoData";
import { priceScale } from "./format";
import type { OrderTicket } from "./ticket";
import { evaluateTicket, isLimitPassed, limitStart, orderPreview } from "./ticket";
import type { Direction } from "./types";

const sol = SPEC_DEMO_MARKETS.find((m) => m.symbol === "SOL-USD");
if (!sol) throw new Error("SOL");
const ticket = (direction: Direction, limit: string, market = "187.01"): OrderTicket => ({
  market: { ...sol, price: exact(market) },
  direction,
  kind: { type: "limit", price: exact(limit) },
  amount: exact("70"),
  amountMode: "margin",
  leverage: 5,
  autoClose: {},
});
const issues = (order: OrderTicket) => {
  const state = evaluateTicket(order, exact("1000"), DEMO_RULES);
  return state.type === "invalid" ? state.issues.map((issue) => issue.type) : [];
};

describe("where a limit starts", () => {
  it.each([
    ["57.41", "57.12", "57.7"],
    ["45309.60", "45083.05", "45536.15"],
    ["1.12", "1.11", "1.13"],
    ["0.047546", "0.047308", "0.047784"],
    // Across a change of decimals, each side takes those of its own price.
    ["1.002", "0.995", "1.01"],
  ])("is 0.5%% from %s, rounded away from it: %s for a long, %s for a short", (market, long, short) => {
    expect(limitStart("long", exact(market)).toString()).toBe(long);
    expect(limitStart("short", exact(market)).toString()).toBe(short);
  });

  it("is never past the market, nor closer than 0.5%", () => {
    for (let i = 1; i < 4000; i += 7) {
      for (const text of [`${i}.${String(i % 100).padStart(2, "0")}`, `0.${String(i * 31).padStart(6, "0")}`]) {
        const market = exact(text);
        for (const direction of ["long", "short"] as const) {
          const start = limitStart(direction, market);
          expect(isLimitPassed(direction, start, market), `${direction} ${text}`).toBe(false);
          const shown = rounded(market, priceScale(market));
          expect(start.minus(shown).abs().greaterThanOrEqualTo(shown.times("0.005")), `${direction} ${text}`).toBe(true);
        }
      }
    }
  });
});

describe("a limit on the wrong side of the price", () => {
  it("is refused on both sides, and allowed at the price shown", () => {
    expect(issues(ticket("long", "190.00"))).toEqual(["limitWrongSide"]);
    expect(issues(ticket("long", "187.02"))).toEqual(["limitWrongSide"]);
    expect(issues(ticket("long", "187.01"))).toEqual([]);
    expect(issues(ticket("long", "180.00"))).toEqual([]);
    expect(issues(ticket("short", "180.00"))).toEqual(["limitWrongSide"]);
    expect(issues(ticket("short", "187.00"))).toEqual(["limitWrongSide"]);
    expect(issues(ticket("short", "187.01"))).toEqual([]);
    expect(issues(ticket("short", "194.00"))).toEqual([]);
  });

  it("reads both prices as they are shown, not by digits nobody sees", () => {
    // $57.41 on screen for each of these.
    for (const market of ["57.406", "57.41", "57.4149"]) {
      expect(isLimitPassed("long", exact("57.41"), exact(market)), market).toBe(false);
      expect(isLimitPassed("short", exact("57.41"), exact(market)), market).toBe(false);
      expect(isLimitPassed("long", exact("57.42"), exact(market)), market).toBe(true);
      expect(isLimitPassed("short", exact("57.40"), exact(market)), market).toBe(true);
    }
    expect(isLimitPassed("long", exact("0.047421"), exact("0.04742"))).toBe(true);
    expect(isLimitPassed("long", exact("0.0474201"), exact("0.04742"))).toBe(false);
  });

  it("says where the market is, and the two ways out", () => {
    expect(limitPassedText("SOL", "long", exact("60"))).toEqual({ said: "SOL is already below $60.00.", fix: "Set a lower price or use Market." });
    expect(limitPassedText("SOL", "short", exact("55"))).toEqual({ said: "SOL is already above $55.00.", fix: "Set a higher price or use Market." });
  });
});

describe("the fill of a resting limit", () => {
  const start: DemoAccount = { available: exact("1000"), positions: [], orders: [] };
  const at = (account: DemoAccount, mark: string) => applyMarks(account, new Map([["SOL-USD", exact(mark)]]), DEMO_RULES, () => "opened");
  const resting = (direction: Direction, limit: string) => placeLimit(start, orderPreview(ticket(direction, limit), exact("70"), DEMO_RULES), "order");

  it("waits on its own side, and opens at its own price when the market reaches it or goes past", () => {
    for (const [direction, limit, waits, reaches] of [
      ["long", "180.00", ["187.01", "250.00", "180.01"], ["180.00", "171.30"]],
      ["short", "194.00", ["187.01", "150.00", "193.99"], ["194.00", "201.70"]],
    ] as const) {
      const account = resting(direction, limit);
      for (const mark of waits) {
        const after = at(account, mark);
        expect(after.events.filled, `${direction} at ${mark}`).toEqual([]);
        expect(after.account.orders).toHaveLength(1);
      }
      for (const mark of reaches) {
        const after = at(account, mark);
        expect(after.events.filled).toHaveLength(1);
        expect(after.account.orders).toEqual([]);
        expect(after.account.positions[0]?.entryPrice.equals(exact(limit)), `${direction} at ${mark}`).toBe(true);
        // The fee, and nothing else, leaves available at the fill.
        expect(after.account.available.toFixed(2)).toBe("929.82");
      }
    }
  });
});
