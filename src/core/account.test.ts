import { describe, expect, it } from "vitest";
import { addMarginTo, cancelLimit, closePosition } from "./account";
import { exact } from "./decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "./demoData";

const account = { available: DEMO_AVAILABLE, positions: DEMO_POSITIONS, orders: [] };

describe("demo account refusals", () => {
  it("leaves the account unchanged for a refused change", () => {
    expect(addMarginTo(account, "demo-doge-long", exact("1801"))).toBe(account);
    expect(addMarginTo(account, "demo-doge-long", exact("0"))).toBe(account);
    expect(addMarginTo(account, "missing", exact("10"))).toBe(account);
    expect(cancelLimit(account, "missing")).toBe(account);
  });

  it("refuses a partial close that leaves under the minimum margin", () => {
    const small = { ...account, positions: [{ ...DEMO_POSITIONS[0]!, margin: exact("12"), size: exact("60") }] };
    expect(closePosition(small, "demo-sol-long", exact("0.25"), exact("187.01"), DEMO_RULES)).toBeUndefined();
    expect(closePosition(small, "demo-sol-long", exact("1"), exact("187.01"), DEMO_RULES)?.ending?.kind).toBe("closed");
  });
});
