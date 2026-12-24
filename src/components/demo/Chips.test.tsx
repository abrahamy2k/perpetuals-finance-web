// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Decimal } from "@/core/decimal";
import { exact } from "@/core/decimal";
import { savedMarkets } from "@/core/live/savedSnapshot";
import { snapshot } from "@/core/position";
import { seededPositions } from "@/core/seed";
import { AddMarginSheet } from "./AddMarginSheet";
import { button, endVisit, keys, openDialog, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** A chip keeps its promise: chosen, its amount goes up with the price for as long as it has to. */

beforeEach(setUpVisit);
afterEach(endVisit);

const markets = new Map(savedMarkets().map((m) => [m.symbol, m]));
const doge = seededPositions((symbol) => markets.get(symbol))?.find((p) => p.marketSymbol === "DOGE-USD");
const market = markets.get("DOGE-USD");
if (!doge || !market) throw new Error("the DOGE position");

function open(available = "1950.14") {
  const onAdded = vi.fn<(amount: Decimal) => void>();
  let [mark, balance] = ["0.047420", available];
  const at = () => (
    <AddMarginSheet open snapshot={snapshot(doge!, exact(mark), market!.rules)} available={exact(balance)} onAddFunds={() => {}} rules={market!.rules} answer="done" onAnswered={() => {}} onAdded={onAdded} onClose={() => {}} />
  );
  const view = render(at());
  return {
    onAdded,
    price: (to: string) => {
      mark = to;
      view.rerender(at());
    },
    balance: (to: string) => {
      balance = to;
      view.rerender(at());
    },
  };
}
const chip = (name: "Clear warning" | "Leave Danger") => sheet().queryByRole("button", { name: new RegExp(`^${name} \\$`) })?.textContent;

describe("a chip that is not chosen", () => {
  it("is worked out at every price, up and down", () => {
    const { price } = open();
    expect(chip("Clear warning")).toBe("Clear warning $22");
    price("0.0470");
    expect(chip("Clear warning")).toBe("Clear warning $38");
    price("0.047420");
    expect(chip("Clear warning")).toBe("Clear warning $22");
  });

  it("Leave Danger comes when the position enters Danger under the sheet", () => {
    const { price } = open();
    expect(chip("Leave Danger")).toBeUndefined();
    price("0.046071");
    expect([chip("Clear warning"), chip("Leave Danger")]).toEqual(["Clear warning $73", "Leave Danger $18"]);
  });
});

describe("a chosen chip", () => {
  it("goes up with its amount until it gets there again, and never down", () => {
    const { price, onAdded } = open();
    tap("Clear warning $22");
    expect(button("Add $22")).toBeTruthy();
    price("0.0470");
    expect(button("Add $38")).toBeTruthy();
    expect(button("Clear warning $38").getAttribute("aria-pressed")).toBe("true");
    price("0.047420");
    expect(button("Add $38")).toBeTruthy();
    // Safe by itself: the chip stays while it is chosen.
    price("0.0500");
    expect(button("Clear warning $38").getAttribute("aria-pressed")).toBe("true");
    tap("Add $38");
    wait(1200);
    expect(onAdded.mock.calls[0]?.[0].toString()).toBe("38");
  });

  it("really reaches Safe, at every price it follows", () => {
    const { price } = open();
    tap(/^Clear warning/);
    for (const to of ["0.0473", "0.0471", "0.0469", "0.0466", "0.0461", "0.0457"]) {
      price(to);
      const amount = exact(/\$(\d+)/.exec(chip("Clear warning") ?? "")?.[1] ?? "0");
      const after = snapshot({ ...doge!, margin: doge!.margin.plus(amount) }, exact(to), market!.rules);
      expect(after.assessment.state, to).toBe("safe");
      expect(after.risk.distanceToLiquidation.greaterThanOrEqualTo(exact("0.055")), to).toBe(true);
    }
  });

  it("is let go by typing, and what was typed stays", () => {
    const { price } = open();
    tap("Clear warning $22");
    tap("Delete");
    price("0.0470");
    expect(button("Add $2")).toBeTruthy();
    expect(chip("Clear warning")).toBe("Clear warning $38");
  });

  it("stops when it is sent: what goes is what was on the button when the finger landed", () => {
    const { price, onAdded } = open();
    tap("Clear warning $22");
    fireEvent.pointerDown(button("Add $22"), { pointerId: 1, button: 0 });
    price("0.0470");
    expect(button("Add $22")).toBeTruthy();
    fireEvent.pointerUp(button("Add $22"), { pointerId: 1, button: 0 });
    fireEvent.click(button("Add $22"));
    price("0.0465");
    expect(button("Adding $22…")).toBeTruthy();
    wait(1200);
    expect(onAdded.mock.calls[0]?.[0].toString()).toBe("22");
  });

  it("a press on Add funds never adds the margin, if money comes in under the finger", () => {
    const { price, balance, onAdded } = open("30");
    tap("Clear warning $22");
    price("0.0470");
    fireEvent.pointerDown(button("Add funds"), { pointerId: 1, button: 0 });
    balance("100");
    const now = button("Add $38");
    fireEvent.pointerUp(now, { pointerId: 1, button: 0 });
    fireEvent.click(now);
    wait(1200);
    expect(onAdded).not.toHaveBeenCalled();
    expect(button("Add $38")).toBeTruthy();
  });

  it("follows the price again after a press whose button became Add funds", () => {
    const { price, balance } = open("30");
    tap("Clear warning $22");
    fireEvent.pointerDown(button("Add $22"), { pointerId: 1, button: 0 });
    balance("10");
    fireEvent.pointerUp(button("Add funds"), { pointerId: 1, button: 0 });
    wait(600);
    const before = openDialog()?.querySelector("[data-meter-state]")?.textContent;
    price("0.0460");
    expect(openDialog()?.querySelector("[data-meter-state]")?.textContent).not.toBe(before);
    expect(button(/^Clear warning \$[3-9]\d/).getAttribute("aria-pressed")).toBe("true");
  });

  it("above available, says so and offers Add funds", () => {
    const { price } = open("30");
    tap("Clear warning $22");
    price("0.0470");
    expect(sheet().getByText("More than you have available.")).toBeTruthy();
    expect(button("Add funds")).toBeTruthy();
    expect(sheet().queryByRole("button", { name: /^Add \$/ })).toBeNull();
  });
});

describe("Add funds from Add margin", () => {
  it("opens over it and comes back with the amount kept", () => {
    visit();
    tap("Positions");
    tap(/ETH-USD/);
    tap("Add margin");
    keys("1400");
    expect(sheet().getByText("You can add up to $1,350.00.")).toBeTruthy();
    tap("Close");
    wait(400);
    tap("Back");
    tap("Home");
    tap("Send");
    keys("1500");
    tap("Continue");
    fireEvent.change(sheet().getByRole("textbox"), { target: { value: "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e" } });
    tap("Continue");
    tap(/^Send \$/);
    wait(1300);
    tap("Done");
    wait(400);
    tap("Positions");
    tap(/ETH-USD/);
    tap("Add margin");
    keys("600");
    tap("Add funds");
    // The sheet on top is Add funds; the one under it waits.
    const sheets = [...document.querySelectorAll("dialog[open]")];
    expect(sheets).toHaveLength(2);
    const top = sheets.find((s) => s.getAttribute("aria-labelledby") === "add-funds-title") as HTMLElement;
    fireEvent.click([...top.querySelectorAll("button")].find((b) => b.textContent === "$500")!);
    fireEvent.click([...top.querySelectorAll("button")].find((b) => b.textContent === "Add $500")!);
    wait(1500);
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
    expect(screen.getByText("$949.14 available")).toBeTruthy();
    expect(button("Add $600").disabled).toBe(false);
  });
});
