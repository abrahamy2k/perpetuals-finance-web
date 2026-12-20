import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { DEMO_RULES, SPEC_DEMO_MARKETS } from "./demoData";
import { hasPriceMoved } from "./orderFlow";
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

describe("price moved (flows.md §6, 0.50% or a change of state)", () => {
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
