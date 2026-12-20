import { describe, expect, it } from "vitest";
import { exact } from "./decimal";
import { DEMO_POSITIONS, DEMO_RULES } from "./demoData";
import { dollars, liquidationPrice } from "./format";
import { checkTrigger } from "./triggers";

const [sol, eth] = DEMO_POSITIONS;
if (!sol || !eth) throw new Error("demo positions");

describe("triggers on the mark", () => {
  it("does nothing between the stop loss and the take profit", () => {
    expect(checkTrigger(sol, exact("187.01"), DEMO_RULES)).toBeUndefined();
  });

  it("fills the SOL take profit at $200.64 and the stop loss at $173.28", () => {
    const tp = checkTrigger(sol, exact("200.70"), DEMO_RULES);
    expect(tp?.type).toBe("takeProfit");
    expect(tp && tp.type !== "liquidated" && dollars(tp.estimate.netPnL)).toBe("$34.81");
    const sl = checkTrigger(sol, exact("173.20"), DEMO_RULES);
    expect(sl?.type).toBe("stopLoss");
    expect(sl && sl.type !== "liquidated" && dollars(sl.estimate.netPnL)).toBe("−$17.67");
  });

  it("liquidates at the liquidation price when the mark reaches it", () => {
    const noAutoClose = { ...sol, autoClose: {} };
    const hit = checkTrigger(noAutoClose, exact("146.80"), DEMO_RULES);
    expect(hit?.type).toBe("liquidated");
    expect(hit && liquidationPrice(hit.price, "long")).toBe("$146.84");
  });

  it("reads a short the other way", () => {
    const short = { ...eth, autoClose: { takeProfit: exact("3700"), stopLoss: exact("3900") } };
    expect(checkTrigger(short, exact("3690"), DEMO_RULES)?.type).toBe("takeProfit");
    expect(checkTrigger(short, exact("3905"), DEMO_RULES)?.type).toBe("stopLoss");
  });
});
