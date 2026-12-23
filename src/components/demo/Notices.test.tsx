// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannerText, button, endVisit, keys, openDialog, openTicket, restLimit, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** News over a sheet or a result, what counts as read, one banner for each cause, and the balance that hides. */

let titleTop = 200;
beforeEach(() => {
  setUpVisit();
  titleTop = 200;
  // The row of the title is where the test puts it, 44 high; the notice is one line.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(this: Element) {
    const row = this.tagName === "HEADER" || this.id.endsWith("-title");
    return { top: row ? titleTop : 0, bottom: row ? titleTop + 44 : 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(44);
});
afterEach(() => {
  endVisit();
  vi.restoreAllMocks();
});

const over = () => openDialog()?.querySelector<HTMLElement>("[data-notice-over]") ?? undefined;
const overText = () => over()?.querySelector(".demo-banner")?.textContent;
const moveOf = (symbol: string, price: string, afterMs: number) => ({ move: { symbol, price, afterMs } });
const DOGE_LOST = "DOGE long liquidated at $0.2118. Its margin is lost.";

describe("news over a sheet", () => {
  const review = () => {
    openTicket("SOL");
    keys("70");
    tap("Review");
  };

  it("is seen and announced at the top, and a tap only lets it go", () => {
    visit(moveOf("DOGE-USD", "0.2100", 6000));
    review();
    wait(6000);
    expect(overText()).toBe(DOGE_LOST);
    expect(over()?.style.top).toBe("8px");
    expect(within(over()!).getByRole("status").textContent).toBe(DOGE_LOST);
    expect(within(over()!).queryByRole("button", { name: "View position" })).toBeNull();
    fireEvent.click(within(over()!).getByRole("button", { name: "Dismiss" }));
    wait(200);
    expect(over()).toBeUndefined();
    // Nothing under it has changed.
    expect(button("Open long · $70")).toBeTruthy();
    // To let it go is not to read the ending.
    tap("Close");
    wait(400);
    tap("Back");
    expect(screen.getByText("DOGE liquidated · margin lost")).toBeTruthy();
  });

  it("is told over a sheet opened from Home, and by Home's line when the sheet has gone", () => {
    visit(moveOf("DOGE-USD", "0.2100", 3000));
    tap("Send");
    wait(3500);
    expect(overText()).toBe(DOGE_LOST);
    fireEvent.click(within(over()!).getByRole("button", { name: "Dismiss" }));
    wait(200);
    tap("Close");
    wait(400);
    expect(bannerText()).toBeUndefined();
    expect(screen.getByText("DOGE liquidated · margin lost")).toBeTruthy();
  });

  it("is announced once, however many sheets come and go", () => {
    const regions = () => [...document.querySelectorAll("[role='status']:is([aria-live='assertive'], [aria-live='polite'])")].filter((region) => region.textContent === DOGE_LOST);
    visit(moveOf("DOGE-USD", "0.2100", 6000));
    review();
    wait(6000);
    expect(regions()).toHaveLength(1);
    tap("Close");
    wait(400);
    expect(bannerText()).toBe(DOGE_LOST);
    expect(regions()).toHaveLength(0);
    // It is still there to be read, without being said.
    expect(screen.getAllByText(DOGE_LOST).some((node) => node.getAttribute("role") === "status")).toBe(true);
    tap("Review");
    wait(400);
    expect(overText()).toBe(DOGE_LOST);
    expect(regions()).toHaveLength(0);
  });

  it("stays gone when its sheet closes while it leaves", () => {
    visit(moveOf("DOGE-USD", "0.2100", 6000));
    review();
    wait(6000);
    fireEvent.click(within(over()!).getByRole("button", { name: "Dismiss" }));
    wait(50);
    tap("Close");
    wait(400);
    expect(bannerText()).toBeUndefined();
  });

  it("gives the focus to the title of the sheet when it is let go with the keyboard", () => {
    visit(moveOf("DOGE-USD", "0.2100", 6000));
    review();
    wait(6000);
    const dismiss = within(over()!).getByRole("button", { name: "Dismiss" });
    dismiss.focus();
    fireEvent.click(dismiss);
    wait(200);
    expect(document.activeElement?.textContent).toBe("Review");
  });

  it("a limit that fills waits for room or for the sheet to close; a liquidation takes the title's row", () => {
    titleTop = 20;
    visit(moveOf("SOL-USD", "179.90", 20_000));
    restLimit("SOL", "180");
    openTicket("BTC");
    keys("70");
    tap("Review");
    wait(20_000);
    expect(over()).toBeUndefined();
    tap("Close");
    wait(400);
    expect(bannerText()).toBe("SOL limit long filled at $180.00.");
  });

  it("a liquidation with no room stands on the title until it is let go", () => {
    titleTop = 20;
    visit(moveOf("DOGE-USD", "0.2100", 6000));
    review();
    wait(6000);
    expect(overText()).toBe(DOGE_LOST);
    // Down to 8 px past the row, and no further: 20 + 44 + 8 is its bottom edge.
    expect(over()?.style.top).toBe("28px");
    expect(button("Open long · $70").disabled).toBe(false);
    fireEvent.click(within(over()!).getByRole("button", { name: "Dismiss" }));
    wait(200);
    expect(over()).toBeUndefined();
  });

  it("waits for the answer to what is being sent", () => {
    visit(moveOf("DOGE-USD", "0.2100", 6000));
    review();
    // The ticket took 1.2 s, so it ends while the order is on its way.
    wait(4400);
    const send = button("Open long · $70");
    fireEvent.click(send);
    for (let i = 0; i < 12 && !sheet().queryByText("Long SOL opened"); i += 1) {
      expect(over()).toBeUndefined();
      wait(100);
    }
    wait(1000);
    expect(overText()).toBe(DOGE_LOST);
  });

  it("goes with a swipe too", () => {
    visit(moveOf("DOGE-USD", "0.2100", 6000));
    review();
    wait(6000);
    const notice = within(over()!).getByRole("button", { name: "Dismiss" });
    fireEvent.pointerDown(notice, { pointerId: 1, clientY: 30 });
    fireEvent.pointerUp(notice, { pointerId: 1, clientY: 4 });
    wait(200);
    expect(over()).toBeUndefined();
  });
});

describe("an ending that has been seen", () => {
  it("takes its banner and Home's line with it, whichever way in", () => {
    visit(moveOf("DOGE-USD", "0.2100", 3000));
    tap("Markets");
    wait(3000);
    expect(bannerText()).toBe(DOGE_LOST);
    tap("Positions");
    expect(bannerText()).toBe(DOGE_LOST);
    tap("View position");
    wait(400);
    tap("Done");
    tap("Home");
    expect(bannerText()).toBeUndefined();
    expect(screen.queryByText("DOGE liquidated · margin lost")).toBeNull();
  });

  it("offers Done alone after a liquidation", () => {
    visit(moveOf("DOGE-USD", "0.2100", 1500));
    tap("Positions");
    tap(/DOGE-USD/);
    wait(2000);
    expect(within(document.querySelector("footer") as HTMLElement).getAllByRole("button").map((b) => b.textContent)).toEqual(["Done"]);
  });
});

describe("with no prices", () => {
  it("every screen with money says the same and offers Try again, which brings them back", () => {
    visit({ feed: "error" });
    const told = () => [screen.getAllByText("Prices are not updating. Check your connection.").length, screen.getAllByRole("button", { name: "Try again" }).length];
    expect(told()).toEqual([1, 1]);
    for (const tab of ["Markets", "Wallet", "Positions"]) {
      tap(tab);
      expect(told(), tab).toEqual([1, 1]);
    }
    tap(/SOL-USD/);
    expect(told()).toEqual([1, 1]);
    expect(screen.getByText("Trading is paused until prices update.")).toBeTruthy();
    expect(screen.queryByText(/Prices are delayed/)).toBeNull();
    tap("Try again");
    wait(4000);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("the balance", () => {
  it("is hidden by one switch on Home and Wallet, every amount of it, for the whole visit", () => {
    visit();
    const figures = () => document.querySelector("main")?.textContent ?? "";
    tap("Hide balance");
    expect(figures()).not.toMatch(/\$1,950\.14|\$2,3/);
    tap("Wallet");
    const balance = () => screen.getByRole("heading", { name: "Balance" }).parentElement?.textContent;
    expect(balance()).not.toContain("$");
    expect(screen.getAllByText("Hidden").length).toBe(5);
    // Activity stays: there a person looks for one thing.
    expect(screen.getAllByRole("listitem").some((row) => row.textContent?.includes("$"))).toBe(true);
    tap("Positions");
    expect(screen.getAllByText(/^[+−]\$/).length).toBeGreaterThan(0);
    tap("Wallet");
    tap("Show balance");
    expect(balance()).toContain("$1,950.14");
    tap("Home");
    expect(button("Hide balance")).toBeTruthy();
  });
});

describe("Send with nothing available", () => {
  it("says so and opens Add funds over it, then has something to send", () => {
    visit();
    tap("Send");
    tap("Max");
    tap("Continue");
    fireEvent.change(sheet().getByRole("textbox"), { target: { value: "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e" } });
    tap("Continue");
    tap(/^Send \$/);
    wait(1300);
    tap("Done");
    wait(400);
    tap("Wallet");
    tap("Send");
    expect(sheet().getByText("Nothing available to send.")).toBeTruthy();
    expect(sheet().queryByRole("button", { name: "Continue" })).toBeNull();
    tap("Add funds");
    const funds = () => within(document.querySelector("[aria-labelledby='add-funds-title']") as HTMLElement);
    fireEvent.click(funds().getByRole("button", { name: "$500" }));
    fireEvent.click(funds().getByRole("button", { name: "Add $500" }));
    act(() => vi.advanceTimersByTime(1000));
    wait(500);
    expect(sheet().getByText("$500.00 available")).toBeTruthy();
    expect(button("Continue")).toBeTruthy();
  });
});
