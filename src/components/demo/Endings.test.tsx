// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exact } from "@/core/decimal";
import type { ClosedSummary } from "./endings";
import { closedWords } from "./endings";
import { bannerText, button, endVisit, keys, openDialog, openTicket, restLimit, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** Everything ends on one screen: a title, one figure with its two lines, and rows. */

const position = { marketSymbol: "DOGE-USD", direction: "long", margin: exact("200"), result: exact("-20.88"), returned: exact("180.02") } as const;

describe("the words of a position that ended", () => {
  const words = (closed: Partial<ClosedSummary> & Pick<ClosedSummary, "kind">) => closedWords({ ...position, ...closed });

  it("closed by the person", () => {
    expect(words({ kind: "closed" })).toEqual({
      title: "Long DOGE closed",
      figure: "−$20.88",
      tone: "loss",
      lines: ["result", "after fees"],
      rows: [
        ["Back to available", "$180.02"],
        ["Margin", "$200.00"],
      ],
    });
  });

  it("closed by its auto close, with the price", () => {
    const { title, tone, rows } = words({ kind: "takeProfit", direction: "short", price: exact("0.0500"), result: exact("12.5") });
    expect([title, tone, rows[0]]).toEqual(["DOGE take profit filled", "gain", ["Price", "$0.050000"]]);
    expect(words({ kind: "stopLoss", price: exact("0.0500") }).title).toBe("DOGE stop loss filled");
  });

  it("liquidated: the margin is the figure, and no $0.00 came back", () => {
    const ended = words({ kind: "liquidated", price: exact("0.045358"), whileDelayed: true });
    expect(ended).toEqual({
      title: "DOGE long liquidated",
      figure: "−$200.00",
      tone: "loss",
      lines: ["margin", "lost"],
      rows: [["Liquidation price", "$0.045358"]],
      notes: ["It happened while prices were delayed.", "Your other funds were not affected."],
    });
    expect(words({ kind: "liquidated", price: exact("0.045358") }).notes).toEqual(["Your other funds were not affected."]);
  });
});

describe("in the demo", () => {
  beforeEach(setUpVisit);
  afterEach(endVisit);

  const said = () => document.getElementById(document.activeElement?.getAttribute("aria-describedby") ?? "")?.textContent;

  it("says the title of an opening once, then its distance and state", () => {
    visit();
    openTicket("ETH");
    keys("70");
    tap("Review");
    tap(/^Open long/);
    wait(1300);
    expect(document.activeElement?.textContent).toBe("Long ETH opened");
    expect(said()).toBe("9.5% to liquidation, No warning");
    expect(openDialog()?.querySelectorAll("[aria-live], [role='status']").length).toBe(0);
  });

  it.each([
    ["stop loss", "Stop loss price", "185", "184.90", "SOL stop loss filled"],
    ["take profit", "Take profit price", "190", "190.10", "SOL take profit filled"],
  ])("turns the result into the ending when a %s fills while it is on screen", (_, field, at, reached, title) => {
    visit({ move: { symbol: "SOL-USD", price: reached, afterMs: 12_000 } });
    openTicket("SOL");
    keys("70");
    fireEvent.click(screen.getByRole("switch", { name: "Auto close" }));
    wait(100);
    const input = sheet().getByLabelText<HTMLInputElement>(field);
    fireEvent.focus(input);
    for (const key of at) fireEvent.keyDown(input, { key });
    tap("Set");
    wait(400);
    tap("Review");
    tap(/^Open long/);
    wait(1300);
    expect(sheet().getByRole("heading", { name: "Long SOL opened" })).toBeTruthy();
    const view = button("View position");
    const done = button("Done");
    wait(12_000);
    expect(sheet().getByRole("heading", { name: title })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe(title);
    expect(openDialog()?.textContent).not.toMatch(/Safe|to liquidation/);
    // Done is the same button, where it was. The other has gone, and a finger that was on it does nothing.
    expect(button("Done")).toBe(done);
    expect(view.isConnected).toBe(false);
    fireEvent.click(view);
    expect(sheet().getByRole("heading", { name: title })).toBeTruthy();
    // It has been read: nothing tells it again.
    tap("Done");
    wait(600);
    expect(bannerText()).toBeUndefined();
    tap("Home");
    expect(screen.queryByText(new RegExp(`^${title}`))).toBeNull();
  });

  it("speaks only of the position it opened, and never of one that was opened and closed before it", () => {
    visit();
    openTicket("SOL");
    keys("70");
    tap("Review");
    tap(/^Open long/);
    wait(1300);
    tap("View position");
    wait(600);
    tap("Close");
    tap("100%");
    tap("Close 100%");
    wait(2500);
    tap("Done");
    wait(1000);
    openTicket("ETH");
    keys("70");
    tap("Review");
    // The final words do not show it: what takes the focus on the way does, and a screen reader says it.
    const heard: (string | null)[] = [];
    const listen = ({ target }: FocusEvent) => target instanceof HTMLHeadingElement && heard.push(target.textContent);
    document.addEventListener("focusin", listen);
    tap(/^Open long/);
    wait(1300);
    document.removeEventListener("focusin", listen);
    expect(sheet().getByRole("heading", { name: "Long ETH opened" })).toBeTruthy();
    expect(heard).toEqual(["Long ETH opened"]);
  });

  it("goes to its own position when another order is found while it is on screen", () => {
    visit({ orderAnswer: "unknown", resolveAfterMs: 9000 });
    openTicket("SOL");
    keys("70");
    tap("Review");
    tap(/^Open long/);
    wait(1300);
    tap("Close");
    wait(400);
    tap("Back");
    openTicket("ETH");
    keys("70");
    tap("Review");
    tap(/^Open long/);
    wait(1300);
    expect(sheet().getByRole("heading", { name: "Long ETH opened" })).toBeTruthy();
    wait(9000);
    expect(sheet().getByRole("heading", { name: "Long ETH opened" })).toBeTruthy();
    tap("View position");
    wait(600);
    expect(document.querySelector("header")?.textContent).toBe("ETHLong 10X");
  });

  it("keeps a placed limit as it is when it fills: what it says is still true", () => {
    visit({ move: { symbol: "SOL-USD", price: "179.90", afterMs: 9000 } });
    openTicket("SOL");
    tap("Limit");
    keys("180");
    tap("Margin $0, type with the keypad");
    keys("70");
    tap("Review");
    tap(/^Place limit long/);
    wait(1300);
    const words = openDialog()?.textContent;
    expect(words).toContain("SOL limit long placed");
    expect(said()).toBe("$180.00, opens if reached");
    wait(9000);
    expect(openDialog()?.textContent).toContain("SOL limit long placed");
    expect(sheet().getAllByRole("button").map((item) => item.textContent)).toContain("Done");
  });

  it("goes to the order's row from its Done", () => {
    visit();
    restLimit("SOL", "180");
    expect(screen.getByRole("heading", { name: "Orders" })).toBeTruthy();
  });

  it.each([
    ["notSent", "Not sent", "Nothing was charged.\nCheck your connection.", ["Done", "Try again"], true],
    ["rejected", "Not sent", "The network did not accept it.\nNothing was charged.", ["Done", "Try again"], true],
    ["unknown", "No answer yet", "It may have been sent. Follow it in Wallet.", ["View wallet"], false],
    ["sent", "USDC sent", undefined, ["Done"], false],
  ] as const)("ends a send that was %s on the same screen", (outcome, title, note, buttons, quiet) => {
    visit({ sendOutcome: outcome, resolveAfterMs: 60_000 });
    tap("Send");
    keys("40");
    tap("Continue");
    fireEvent.change(sheet().getByRole("textbox"), { target: { value: `0x${"a1".repeat(20)}` } });
    tap("Continue");
    tap(/^Send \$40/);
    wait(12_000);
    expect(document.activeElement?.textContent).toBe(title);
    expect(said()).toBe("$40.00, to 0xa1a1…a1a1");
    if (note) expect(openDialog()?.querySelector("p.whitespace-pre-line")?.textContent).toBe(note);
    expect(sheet().getAllByRole("button").map((item) => item.textContent)).toEqual(buttons);
    expect(sheet().getByText("$40.00").className.includes("text-text-secondary")).toBe(quiet);
  });
});
