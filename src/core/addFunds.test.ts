import { describe, expect, it } from "vitest";
import { checkAddFunds, isAddFundsOutcome, roomToCap } from "./addFunds";
import { exact } from "./decimal";
import { DEMO_AVAILABLE } from "./demoData";
import { dollars } from "./format";

describe("add funds (flows.md §7)", () => {
  it("adds to available up to the $10,000.00 cap", () => {
    const check = checkAddFunds(exact("1000"), DEMO_AVAILABLE);
    expect(check.type === "valid" && dollars(check.availableAfter)).toBe("$2,950.14");
    expect(dollars(roomToCap(DEMO_AVAILABLE))).toBe("$8,049.86");
  });

  it("reports the room left when the cap would be passed", () => {
    const check = checkAddFunds(exact("1000"), exact("9500"));
    expect(check.type).toBe("limitReached");
    expect(check.type === "limitReached" && dollars(check.room)).toBe("$500.00");
    expect(checkAddFunds(exact("500"), exact("9500")).type).toBe("valid");
    expect(roomToCap(exact("12000")).isZero()).toBe(true);
  });

  it("knows its outcomes", () => {
    expect(isAddFundsOutcome("failed")).toBe(true);
    expect(isAddFundsOutcome("lost")).toBe(false);
  });
});
