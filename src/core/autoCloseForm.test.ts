import { describe, expect, it } from "vitest";
import type { AutoCloseBasis } from "./autoCloseForm";
import { autoCloseMessage, priceForReturn, resultAt, returnForPrice, returnText } from "./autoCloseForm";
import { exact } from "./decimal";
import { price } from "./format";
import { checkAutoClose } from "./ticket";

const sol: AutoCloseBasis = {
  direction: "long",
  referencePrice: exact("187.01"),
  leverage: 5,
  liquidationPrice: exact("150.546"),
  size: exact("350"),
};

describe("auto close form", () => {
  it("links price and return: +50% is $205.71 and −25% is $177.66", () => {
    const tp = priceForReturn(exact("0.5"), sol);
    const sl = priceForReturn(exact("-0.25"), sol);
    expect(price(tp)).toBe("$205.71");
    expect(price(sl)).toBe("$177.66");
    expect(resultAt(tp, sol)).toBe("+$35.00 before fees");
    expect(resultAt(sl, sol)).toBe("−$17.50 before fees");
    expect(returnText(returnForPrice(exact("145"), sol))).toBe("−112.32%");
  });

  it("measures an open position's returns from its entry: $200.64 is +50% on the SOL long", () => {
    const position: AutoCloseBasis = { ...sol, entryPrice: exact("182.40") };
    expect(price(priceForReturn(exact("0.5"), position))).toBe("$200.64");
    expect(price(priceForReturn(exact("-0.25"), position))).toBe("$173.28");
  });

  it("waits for the size before showing a dollar result", () => {
    expect(resultAt(exact("200"), { ...sol, size: undefined })).toBeUndefined();
  });

  it("explains each rule with the figures it needs", () => {
    const beyond = checkAutoClose({ ...sol, autoClose: { stopLoss: exact("145") } }).issues[0];
    expect(beyond && autoCloseMessage(beyond, sol, exact("145"))).toBe(
      "This position is liquidated at $150.55, before this stop loss. Set it above $150.55.",
    );
    const wrong = checkAutoClose({ ...sol, autoClose: { stopLoss: exact("190") } }).issues[0];
    expect(wrong && autoCloseMessage(wrong, sol, exact("190"))).toBe(
      "A stop loss on a long must be below the current price, $187.01. At $190.00 it would close at once.",
    );
    const tp = checkAutoClose({ ...sol, autoClose: { takeProfit: exact("180") } }).issues[0];
    expect(tp && autoCloseMessage(tp, sol, exact("180"))).toBe(
      "A take profit on a long must be above the current price, $187.01.",
    );
    const short: AutoCloseBasis = { ...sol, direction: "short", liquidationPrice: exact("223.47695") };
    const shortBeyond = checkAutoClose({ ...short, autoClose: { stopLoss: exact("230") } }).issues[0];
    expect(shortBeyond && autoCloseMessage(shortBeyond, short, exact("230"))).toBe(
      "This position is liquidated at $223.47, before this stop loss. Set it below $223.47.",
    );
    const shortEth: AutoCloseBasis = { ...short, referencePrice: exact("3790.12"), liquidationPrice: exact("4500") };
    const shortWrong = checkAutoClose({ ...shortEth, autoClose: { stopLoss: exact("3750") } }).issues[0];
    expect(shortWrong && autoCloseMessage(shortWrong, shortEth, exact("3750"))).toBe(
      "A stop loss on a short must be above the current price, $3,790.12. At $3,750.00 it would close at once.",
    );
    const shortTp = checkAutoClose({ ...short, autoClose: { takeProfit: exact("190") } }).issues[0];
    expect(shortTp && autoCloseMessage(shortTp, short, exact("190"))).toBe(
      "A take profit on a short must be below the current price, $187.01.",
    );
    expect(tp && autoCloseMessage(tp, { ...sol, referencePrice: exact("180") }, exact("170"), true)).toBe(
      "A take profit on a long must be above the limit price, $180.00.",
    );
  });
});
