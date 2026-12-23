// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Decimal } from "@/core/decimal";
import { exact } from "@/core/decimal";
import { savedMarkets } from "@/core/live/savedSnapshot";
import type { PositionSnapshot } from "@/core/position";
import { snapshot } from "@/core/position";
import { seededPositions } from "@/core/seed";
import type { AutoClose, Position } from "@/core/types";
import { AutoCloseSheet } from "./AutoCloseSheet";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, right: 358, top: 0, bottom: 220, width: 358, height: 220, x: 0, y: 0, toJSON: () => ({}) });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const markets = new Map(savedMarkets().map((m) => [m.symbol, m]));
const [sol, eth, doge] = seededPositions((symbol) => markets.get(symbol)) ?? [];
if (!sol || !eth || !doge) throw new Error("the example positions");
const at = (position: Position, mark?: string): PositionSnapshot => {
  const market = markets.get(position.marketSymbol);
  if (!market) throw new Error("no market");
  return snapshot(position, mark ? exact(mark) : market.price, market.rules);
};

function open(position: Position, mark?: string, autoClose: AutoClose = position.autoClose) {
  const onSet = vi.fn<(autoClose: AutoClose) => void>();
  const sheet = (s: PositionSnapshot, stale = false) => (
    <AutoCloseSheet
      open
      isLimit={false}
      current={autoClose}
      basis={{
        direction: position.direction,
        referencePrice: s.markPrice,
        leverage: position.leverage,
        liquidationPrice: s.liquidationPrice,
        size: position.size,
        entryPrice: position.entryPrice,
        margin: position.margin,
      }}
      points={[
        { t: 0, p: position.entryPrice.toNumber() },
        { t: 1, p: s.markPrice.toNumber() },
      ]}
      danger={s.assessment.state === "danger"}
      stale={stale}
      onSet={onSet}
      onClose={() => {}}
    />
  );
  const view = render(sheet(at(position, mark)));
  return { onSet, price: (to: string, stale = false) => view.rerender(sheet(at(position, to), stale)) };
}

const line = (name: "Take profit" | "Stop loss") => screen.getByRole("slider", { name: `${name} line` });
const reads = (name: "Take profit" | "Stop loss") => line(name).getAttribute("aria-valuetext");
const field = (name: "Take profit" | "Stop loss") => screen.getByLabelText<HTMLInputElement>(`${name} price`);
const note = (side: "takeProfit" | "stopLoss") => document.getElementById(`${side}-note`)?.textContent;
const reason = () => document.querySelector("[data-auto-reason]")?.textContent;
const setButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Set" });
const grips = () => document.querySelector("[data-grips]") as HTMLElement;
/** Where a line is drawn, in px from the top of the plot. */
const heightOf = (side: "takeProfit" | "stopLoss") => Number(/translateY\((.+)px\)/.exec(document.querySelector<HTMLElement>(`[data-auto-line='${side}']`)?.style.transform ?? "")?.[1]);
const finger = (y: number) => ({ pointerId: 1, button: 0, clientX: 320, clientY: y });
const take = (y: number) => fireEvent.pointerDown(grips(), finger(y));
const to = (y: number) => fireEvent.pointerMove(grips(), finger(y));
const lift = (y: number) => fireEvent.pointerUp(grips(), finger(y));
const text = (value: Decimal | undefined) => value?.toString();

/** The centre of a grip, in px from the top of the plot. */
const gripOf = (name: "Take profit" | "Stop loss", side: "takeProfit" | "stopLoss") => heightOf(side) + Number.parseFloat(line(name).style.top || "0");

describe("the grips", () => {
  it("stand on their lines while there is room", () => {
    open(sol);
    expect(gripOf("Take profit", "takeProfit")).toBe(heightOf("takeProfit"));
    expect(gripOf("Stop loss", "stopLoss")).toBe(heightOf("stopLoss"));
  });

  it("move apart to 28 px when the lines are closer, which stay on their price, and each is still taken by its own", () => {
    open(sol, undefined, { takeProfit: exact("57.60"), stopLoss: exact("57.04") });
    const lines = [heightOf("takeProfit"), heightOf("stopLoss")] as const;
    expect(lines[1] - lines[0]).toBeLessThan(28);
    const [upper, lower] = [gripOf("Take profit", "takeProfit"), gripOf("Stop loss", "stopLoss")];
    expect(lower - upper).toBeCloseTo(28, 2);
    expect((lower + upper) / 2).toBeCloseTo((lines[0] + lines[1]) / 2, 2);
    // The finger on the lower grip moves the stop loss, and the line does not jump to it.
    take(lower + 6);
    to(lower + 7);
    expect(field("Stop loss").value).toBe("$57.04");
    to(lower + 60);
    expect(field("Stop loss").value).not.toBe("$57.04");
    expect(field("Take profit").value).toBe("$57.60");
  });

  it("does the same with one that is not set yet, on a short too, and keeps both inside the plot", () => {
    open(eth, undefined, { stopLoss: exact("1477.09") });
    const [stop, profit] = [gripOf("Stop loss", "stopLoss"), gripOf("Take profit", "takeProfit")];
    expect(profit - stop).toBeGreaterThanOrEqual(28 - 0.01);
    expect(Math.min(stop, profit)).toBeGreaterThanOrEqual(12);
    expect(Math.max(stop, profit)).toBeLessThanOrEqual(208);
  });
});

describe("the words of the entry", () => {
  const entry = () => screen.getByText(/^Entry /).className;
  const widths = (plot: number) => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(plot);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function width(this: HTMLElement) {
      return this.dataset.words ? (this.textContent ?? "").length * 8 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(12);
  };

  it("go while they would run into the words of a line, and come back when it is moved away", () => {
    widths(300);
    open(sol, undefined, { takeProfit: exact("61.51"), stopLoss: exact("57.04") });
    expect(entry()).toContain("opacity-0");
    const y = heightOf("stopLoss");
    take(y);
    to(y + 50);
    expect(entry()).not.toContain("opacity-0");
    // Its line has not moved or gone.
    expect(document.querySelector("[data-auto-plot] .border-dashed")).toBeTruthy();
  });

  it("give up the amount first, and then the name takes two lines, so no letter is cut", () => {
    const words = () => {
      const label = document.querySelector<HTMLElement>("[data-words='takeProfit']");
      const amount = label?.querySelector("[data-words='takeProfit-amount']")?.className ?? "";
      return [amount.includes("invisible"), label?.firstElementChild?.className.includes("w-min")];
    };
    widths(300);
    open(sol);
    expect(words()).toEqual([false, false]);
    cleanup();
    widths(220);
    open(sol);
    expect(words()).toEqual([true, false]);
    cleanup();
    widths(147);
    open(sol);
    expect(words()).toEqual([true, true]);
  });

  it("stay where there is room beside them", () => {
    widths(700);
    open(sol, undefined, { takeProfit: exact("61.51"), stopLoss: exact("57.04") });
    expect(entry()).not.toContain("opacity-0");
  });
});

describe("the lines under a finger", () => {
  it("move in steps, show the real price, and send nothing until Set", () => {
    const { onSet } = open(sol);
    expect(field("Take profit").value).toBe("$61.51");
    const y = heightOf("takeProfit");
    take(y + 5);
    // It does not jump to the finger, and a tremble moves nothing.
    to(y + 7);
    expect(field("Take profit").value).toBe("$61.51");
    to(y - 25);
    const moved = field("Take profit").value;
    expect(moved).not.toBe("$61.51");
    expect(heightOf("takeProfit")).toBeLessThan(y);
    lift(y - 25);
    to(y - 80);
    expect(field("Take profit").value).toBe(moved);
    expect(onSet).not.toHaveBeenCalled();
    fireEvent.click(setButton());
    expect(`$${text(onSet.mock.calls[0]?.[0].takeProfit)}`).toBe(moved);
    expect(text(onSet.mock.calls[0]?.[0].stopLoss)).toBe("53.12");
  });

  it("stop at the current price and at liquidation, and say why", () => {
    open(sol);
    const y = heightOf("stopLoss");
    take(y);
    to(-400);
    expect(field("Stop loss").value).toBe("$57.04");
    expect(note("stopLoss")).toBe("+10.01% · +$7.01 before fees");
    expect(reason()).toBe("Set it below the current price, $57.33.");
    to(900);
    expect(field("Stop loss").value).toBe("$46.41");
    expect(reason()).toBe("Set it above $45.89, where it is liquidated.");
    expect(setButton().disabled).toBe(false);
  });

  it("go the other way up on a short", () => {
    open(eth);
    const y = heightOf("stopLoss");
    expect(heightOf("takeProfit")).toBeGreaterThan(y);
    take(y);
    to(-400);
    expect(field("Stop loss").value).toBe("$1,603.91");
    expect(reason()).toBe("Set it below $1,609.03, where it is liquidated.");
    expect(field("Take profit").value).toBe("");
  });

  it("keep six decimals on DOGE, and leave a typed price alone until it is moved", () => {
    open(doge, undefined, { stopLoss: exact("0.046123") });
    const y = heightOf("stopLoss");
    take(y);
    to(y - 1);
    lift(y - 1);
    expect(field("Stop loss").value).toBe("$0.046123");
    take(y);
    to(900);
    expect(field("Stop loss").value).toBe("$0.045483");
    expect(note("stopLoss")).toMatch(/^−50% · −\$100\.00 before fees$|^−50\.\d\d% · −\$100\.0\d before fees$/);
  });

  it("a take profit typed past the scale waits at the top, and keeps its price until the finger is back on the scale", () => {
    open(sol, undefined, { takeProfit: exact("90.00") });
    const top = heightOf("takeProfit");
    expect(top).toBe(0);
    // Its grip is whole: 24 high, so its centre is 12 inside.
    expect(gripOf("Take profit", "takeProfit")).toBe(12);
    expect(reads("Take profit")).toMatch(/^\$90\.00/);
    take(top);
    to(4);
    lift(4);
    expect(field("Take profit").value).toBe("$90.00");
    take(top);
    to(60);
    expect(field("Take profit").value).not.toBe("$90.00");
    expect(heightOf("takeProfit")).toBeGreaterThan(40);
  });

  it("work on a position in Danger, with its liquidation line in colour", () => {
    open(doge, "0.0461", {});
    expect(document.querySelector("[data-auto-plot] .bg-risk-danger")).toBeTruthy();
    expect(line("Stop loss").getAttribute("aria-valuemax")).toBe("-40");
    take(heightOf("stopLoss"));
    to(-400);
    expect(field("Stop loss").value).toBe("$0.045962");
    expect(setButton().disabled).toBe(false);
  });

  it("say so when no step fits a stop between the price and liquidation; it can still be typed", () => {
    open(doge, "0.04540", {});
    expect(screen.queryByRole("slider", { name: "Stop loss line" })).toBeNull();
    expect(reason()).toBe("Too close to drag a stop loss. Type it.");
    fireEvent.click(field("Stop loss"));
    expect(screen.getByRole("button", { name: "7" })).toBeTruthy();
  });

  it("take the nearest line only, and not one far from the finger", () => {
    open(sol);
    take(heightOf("stopLoss") + 40);
    to(0);
    expect(field("Stop loss").value).toBe("$53.12");
    expect(field("Take profit").value).toBe("$61.51");
  });
});

describe("on live prices", () => {
  it("says so and stops Set when the price goes past a line that is held", () => {
    const { price } = open(sol);
    const y = heightOf("stopLoss");
    take(y);
    to(-400);
    expect(field("Stop loss").value).toBe("$57.04");
    const [top, bottom] = [heightOf("takeProfit"), heightOf("stopLoss")];
    price("56.90");
    expect(field("Stop loss").value).toBe("$57.04");
    expect(note("stopLoss")).toBe("Set it below the current price, $56.90.");
    expect(reason()).toBe("");
    expect(setButton().disabled).toBe(true);
    expect([heightOf("takeProfit"), heightOf("stopLoss")]).toEqual([top, bottom]);
    // The next move brings it back to where it may be.
    to(-401);
    expect(field("Stop loss").value).toBe("$56.48");
    expect(setButton().disabled).toBe(false);
  });

  it("does the same for a line that was let go and not sent, on either side, until the price comes back", () => {
    const { price, onSet } = open(sol);
    price("61.60");
    expect(note("takeProfit")).toBe("Set it above the current price, $61.60.");
    expect(setButton().disabled).toBe(true);
    fireEvent.click(setButton());
    expect(onSet).not.toHaveBeenCalled();
    expect(reads("Take profit")).toBe("$61.51, +49.98%");
    price("61.40");
    expect(note("takeProfit")).toBe("+49.98% · +$34.99 before fees");
    expect(setButton().disabled).toBe(false);
  });

  it("gives the reason at the price of now", () => {
    const { price } = open(sol);
    take(heightOf("stopLoss"));
    to(-400);
    price("57.40");
    expect(reason()).toContain("$57.40");
  });

  it("keeps the scale still under the finger", () => {
    const { price } = open(sol);
    const y = heightOf("stopLoss");
    take(y);
    price("72.00");
    expect(heightOf("stopLoss")).toBe(y);
    lift(y);
    expect(heightOf("stopLoss")).not.toBe(y);
  });

  it("stops while prices are delayed: nothing moves, by finger or by key, and nothing is set", () => {
    const { price } = open(sol);
    const y = heightOf("stopLoss");
    take(y);
    price("57.332", true);
    fireEvent.keyDown(line("Stop loss"), { key: "ArrowUp" });
    expect(field("Stop loss").value).toBe("$53.12");
    expect(line("Stop loss").getAttribute("aria-disabled")).toBe("true");
    expect(setButton().disabled).toBe(true);
    // The drag ended with the prices: they come back, and the finger must take the line again.
    price("57.332");
    to(-400);
    expect(field("Stop loss").value).toBe("$53.12");
  });
});

describe("without a finger", () => {
  it("each line is a slider that says its price, return and result", () => {
    open(sol);
    expect(reads("Take profit")).toBe("$61.51, +49.98%, +$34.99 before fees");
    fireEvent.keyDown(line("Take profit"), { key: "ArrowUp" });
    expect(reads("Take profit")).toBe("$62.07, +54.99%, +$38.49 before fees");
    fireEvent.keyDown(line("Take profit"), { key: "End" });
    expect(line("Take profit").getAttribute("aria-valuenow")).toBe("100");
    expect(field("Take profit").value).toBe("$67.10");
    fireEvent.keyDown(line("Stop loss"), { key: "Home" });
    expect(field("Stop loss").value).toBe("$46.41");
    fireEvent.keyDown(line("Stop loss"), { key: "ArrowDown" });
    expect(field("Stop loss").value).toBe("$46.41");
    expect(reason()).toBe("Set it above $45.89, where it is liquidated.");
  });

  it("takes an unset line where it waits, and goes up in return on a short too", () => {
    open(eth);
    expect(reads("Take profit")).toBe("Not set");
    fireEvent.keyDown(line("Take profit"), { key: "ArrowUp" });
    const first = Number(line("Take profit").getAttribute("aria-valuenow"));
    fireEvent.keyDown(line("Take profit"), { key: "ArrowUp" });
    expect(Number(line("Take profit").getAttribute("aria-valuenow"))).toBe(first + 5);
  });

  it("the keypad takes the chart's place from a field or from Type, and Chart brings the lines back with what was typed", () => {
    open(sol);
    expect(screen.queryByRole("button", { name: "7" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Type" }));
    expect(screen.queryByRole("slider")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+100%" }));
    fireEvent.click(screen.getByRole("button", { name: "Chart" }));
    expect(line("Take profit").getAttribute("aria-valuenow")).toBe("100");
    // +100% was asked for; the price it rounds to is what is sent, and it returns a little less.
    expect(note("takeProfit")).toBe("+99.96% · +$69.97 before fees");
    fireEvent.keyDown(field("Stop loss"), { key: "5" });
    expect(screen.getByRole("button", { name: "7" })).toBeTruthy();
  });
});
