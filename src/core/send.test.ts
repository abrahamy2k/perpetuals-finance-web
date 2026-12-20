import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { DEMO_AVAILABLE } from "./demoData";
import { dollars } from "./format";
import {
  checkSendAddress,
  checkSendAmount,
  isSendOutcome,
  maxSend,
  normaliseAddress,
  sendReview,
  shortAddress,
} from "./send";

const ADDRESS = "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e";

describe("send amount (flows.md §7)", () => {
  it("leaves room for the $1.00 fee", () => {
    expect(dollars(maxSend(DEMO_AVAILABLE))).toBe("$1,949.14");
    expect(dollars(maxSend(exact("0.40")))).toBe("$0.00");
  });

  it("checks the amount against the minimum and the available balance", () => {
    expect(checkSendAmount(undefined, DEMO_AVAILABLE)).toBe("empty");
    expect(checkSendAmount(exact("0"), DEMO_AVAILABLE)).toBe("empty");
    expect(checkSendAmount(exact("4.99"), DEMO_AVAILABLE)).toBe("belowMinimum");
    expect(checkSendAmount(exact("5"), DEMO_AVAILABLE)).toBe("valid");
    expect(checkSendAmount(exact("250"), DEMO_AVAILABLE)).toBe("valid");
    expect(checkSendAmount(exact("1949.14"), DEMO_AVAILABLE)).toBe("valid");
    expect(checkSendAmount(exact("1949.15"), DEMO_AVAILABLE)).toBe("aboveAvailable");
    expect(checkSendAmount(exact("2500"), DEMO_AVAILABLE)).toBe("aboveAvailable");
  });

  it("reports above available before the minimum when the balance cannot cover the fee", () => {
    expect(checkSendAmount(exact("3"), exact("2"))).toBe("aboveAvailable");
  });
});

describe("send address", () => {
  it("accepts a 0x address of 40 hex characters", () => {
    expect(checkSendAddress("")).toBe("empty");
    expect(checkSendAddress("   ")).toBe("empty");
    expect(checkSendAddress(ADDRESS)).toBe("valid");
    expect(checkSendAddress(` ${ADDRESS}\n`)).toBe("valid");
    expect(checkSendAddress(ADDRESS.slice(0, -1))).toBe("invalid");
    expect(checkSendAddress(`${ADDRESS}0`)).toBe("invalid");
    expect(checkSendAddress(ADDRESS.replace("0x", "0X"))).toBe("invalid");
    expect(checkSendAddress(ADDRESS.replace("f", "g"))).toBe("invalid");
  });

  it("shortens to the prefix, four characters and the last four", () => {
    expect(shortAddress(ADDRESS)).toBe("0x8f3C…A91e");
    expect(normaliseAddress(" 0x12 34 ")).toBe("0x1234");
  });
});

describe("send review", () => {
  it("adds the fee and takes the total from available", () => {
    const review = sendReview(exact("250"), DEMO_AVAILABLE);
    expect(dollars(review.amount)).toBe("$250.00");
    expect(dollars(review.fee)).toBe("$1.00");
    expect(dollars(review.total)).toBe("$251.00");
    expect(dollars(review.availableAfter)).toBe("$1,699.14");
  });

  it("knows the four outcomes", () => {
    expect(isSendOutcome("sent")).toBe(true);
    expect(isSendOutcome("unknown")).toBe(true);
    expect(isSendOutcome("lost")).toBe(false);
    expect(isSendOutcome(undefined)).toBe(false);
  });
});
