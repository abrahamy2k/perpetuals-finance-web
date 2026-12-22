import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { DEMO_RULES, SPEC_DEMO_MARKETS } from "./demoData";
import type { OrderFlowState } from "./orderFlow";
import { hasPriceMoved, nothingCharged, reduceOrderFlow } from "./orderFlow";
import type { OrderTicket } from "./ticket";
import { orderPreview } from "./ticket";

const sol = SPEC_DEMO_MARKETS.find((m) => m.symbol === "SOL-USD");

function previewAt(markPrice: string, leverage = 5) {
  if (!sol) throw new Error("SOL");
  const ticket: OrderTicket = {
    market: { ...sol, price: exact(markPrice) },
    direction: "long",
    kind: { type: "market" },
    amountMode: "margin",
    leverage,
    autoClose: {},
  };
  return orderPreview(ticket, exact("70"), DEMO_RULES);
}

describe("price moved (0.50% or a change of state)", () => {
  it("asks from a 0.50% move, not before", () => {
    const reviewed = previewAt("187.01");
    expect(hasPriceMoved(reviewed, previewAt("187.34"))).toBe(false);
    expect(hasPriceMoved(reviewed, previewAt("187.94505"))).toBe(true);
    expect(hasPriceMoved(reviewed, previewAt("188.00"))).toBe(true);
    expect(hasPriceMoved(reviewed, previewAt("186.00"))).toBe(true);
  });

  it("asks at once when the state changes, even on a small move", () => {
    const reviewed = { ...previewAt("187.01"), assessment: { ...previewAt("187.01").assessment, state: "safe" as const } };
    const current = { ...previewAt("187.02"), assessment: { ...previewAt("187.02").assessment, state: "caution" as const } };
    expect(hasPriceMoved(reviewed, current)).toBe(true);
  });
});

describe("a second try", () => {
  const failed = (type: "rejected" | "notSent"): OrderFlowState => ({ type, preview: previewAt("187.01") });

  it("goes out on the figures of now, not on those of the first try", () => {
    for (const type of ["rejected", "notSent"] as const) {
      const now = reduceOrderFlow(failed(type), { type: "priceUpdated", preview: previewAt("150.00") });
      expect(now).toEqual({ type, preview: previewAt("150.00") });
      expect(nothingCharged(now)).toBe(true);
      const sent = reduceOrderFlow(now, { type: "retry" });
      if (sent.type !== "submitting") throw new Error("not sent");
      expect(sent.preview.entryPrice.toString()).toBe("150");
      expect(sent.limitPrice.toString()).toBe("150.75");
    }
  });

  it("keeps its figures under a 0.50% move, as while reviewing", () => {
    const before = failed("rejected");
    expect(reduceOrderFlow(before, { type: "priceUpdated", preview: previewAt("187.34") })).toBe(before);
  });

  it("follows a change into or out of Danger, for a limit order too", () => {
    const limit = (state: "safe" | "danger") => {
      const preview = previewAt("187.01");
      return { ...preview, kind: { type: "limit" as const, price: exact("187.01") }, assessment: { ...preview.assessment, state } };
    };
    const now = reduceOrderFlow({ type: "rejected", preview: limit("safe") }, { type: "priceUpdated", preview: limit("danger") });
    expect(now).toEqual({ type: "rejected", preview: limit("danger") });
  });
});
