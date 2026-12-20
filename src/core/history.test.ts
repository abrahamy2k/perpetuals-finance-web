import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { cashAmount, relativeTime, seededHistory } from "./history";

describe("history (flows.md §7)", () => {
  const now = 1_000_000_000_000;
  it("seeds the demo account's past with relative times", () => {
    const rows = seededHistory(now);
    expect(rows.map((r) => r.title)).toEqual(["Opened long", "Opened short", "Closed long", "Stop loss · short", "Funding", "Add funds"]);
    expect(rows.find((r) => r.id === "h-xrp")?.value).toBe("+$34.28");
    expect(rows.find((r) => r.id === "h-trx")?.value).toBe("−$5.64");
  });

  it("reads times relative to now", () => {
    expect(relativeTime(now - 10_000, now)).toBe("Just now");
    expect(relativeTime(now - 12 * 60_000, now)).toBe("12 min ago");
    expect(relativeTime(now - 2 * 3_600_000, now)).toBe("2h ago");
    expect(relativeTime(now - 30 * 3_600_000, now)).toBe("Yesterday");
    expect(relativeTime(now - 72 * 3_600_000, now)).toBe("3 days ago");
  });

  it("signs cash amounts", () => {
    expect(cashAmount(exact("-251"))).toBe("−$251.00");
    expect(cashAmount(exact("500"))).toBe("+$500.00");
  });
});
