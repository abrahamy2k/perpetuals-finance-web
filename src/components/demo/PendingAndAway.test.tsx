// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { createMarketData } from "@/core/live";
import { accountSummary, snapshot } from "@/core/position";
import { AddMarginSheet } from "./AddMarginSheet";
import { BANNER_SPACE_PROPERTY } from "./ConfirmationBanner";
import { DemoRoot } from "./DemoRoot";
import type { ScriptedMove } from "./feedMode";
import type { HomeLine } from "./HomeScreen";
import { HomeScreen } from "./HomeScreen";
import { resolvedRow } from "@/core/pending";
import { rewardCards } from "@/core/rewards";

/** Meter widths, Home lines, pending writes, away events and the side control. */

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = (query: string) =>
    ({ matches: query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.style.removeProperty(BANNER_SPACE_PROPERTY);
});

const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));
const SEEDED = { available: DEMO_AVAILABLE, positions: DEMO_POSITIONS };
const doge = DEMO_POSITIONS.find((p) => p.id === "demo-doge-long") ?? DEMO_POSITIONS[0]!;

function renderRoot(props: Partial<ComponentProps<typeof DemoRoot>> = {}, move?: ScriptedMove) {
  vi.useFakeTimers();
  render(
    <DemoRoot
      sendOutcome="sent"
      addFundsOutcome="added"
      orderAnswer="filled"
      closeAnswer="done"
      marginAnswer="done"
      feed="frozen"
      move={move}
      resolveAfterMs={8000}
      {...props}
    />,
  );
  act(() => vi.advanceTimersByTime(50));
}
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string | RegExp) => {
  const button = screen.getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
  wait(600);
};
const keys = (text: string) => {
  for (const key of text) tap(key);
};
const onHome = () => screen.queryByRole("heading", { name: "Home" }) !== null;
const axesOf = (element: Element | null) => (element as HTMLElement | null)?.style.fontVariationSettings;
function openSolTicket() {
  tap("New trade");
  fireEvent.click(within(screen.getByRole("dialog", { name: /Trade/i })).getAllByRole("button", { name: /^SOL/ })[0]!);
  wait(600);
}

describe("the figure takes its state width on every meter surface", () => {
  it("Add margin shows the position now on open, then steps to the after reading", () => {
    render(
      <AddMarginSheet open snapshot={snapshot(doge, exact("0.2150"), DEMO_RULES)} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />,
    );
    const figure = () => document.querySelector("dialog [data-meter-state]");
    expect(figure()?.textContent).toBe("1.5%");
    expect(axesOf(figure())).toBe('"wdth" 88, "wght" 680');
    fireEvent.click(screen.getByRole("button", { name: "Leave Danger $27" }));
    expect(figure()?.textContent).toBe("2.9%");
    expect(axesOf(figure())).toBe('"wdth" 106, "wght" 520');
    fireEvent.click(screen.getByRole("button", { name: "Reach Safe $171" }));
    expect(figure()?.textContent).toBe("10.8%");
    expect(axesOf(figure())).toBe('"wdth" 125, "wght" 400');
  });

  it("Review draws SOL $70 at 5X in the Safe width", () => {
    renderRoot();
    openSolTicket();
    keys("70");
    tap("Review");
    const figure = document.querySelector("dialog[open] [data-meter-state]");
    expect(figure?.textContent).toBe("19.5%");
    expect(axesOf(figure)).toBe('"wdth" 125, "wght" 400');
  });
});

describe("the Home line", () => {
  const line = (over: Partial<Extract<HomeLine, { kind: "risk" }>> = {}): HomeLine => ({
    kind: "risk",
    state: "danger",
    ticker: "DOGE",
    side: "long",
    distance: "1.5%",
    liquidation: "$0.2118",
    threshold: "under 5% to liquidation",
    delayed: false,
    onAction: () => {},
    onOpen: () => {},
    ...over,
  });
  const home = (props: Partial<ComponentProps<typeof HomeScreen>>) =>
    render(<HomeScreen markets={markets} rewards={rewardCards({})} account={{ available: DEMO_AVAILABLE, reservedForOrders: exact("0"), heldWhileChecking: exact("0"), marginInPositions: exact("420"), unrealisedPnL: exact("-78.39"), equity: exact("2291.75") }} onAction={() => {}} onTab={() => {}} onOpenMarket={() => {}} {...props} />);

  it("sets Danger in the wide label voice with the ticker through the axes, and names the state", () => {
    const { container } = home({ line: line() });
    const row = container.querySelector("[data-state='danger']");
    expect(row?.querySelector(".type-wide-label")).not.toBeNull();
    expect(row?.querySelector(".type-wide-card-title")?.textContent).toBe("DOGE");
    expect(row?.querySelector(".sr-only")?.textContent).toBe("Danger. DOGE long, 1.5% to liquidation.");
    expect(row?.getAttribute("role")).toBeNull();
  });

  it("while delayed says so, ends in a chevron and opens the position as a whole", () => {
    const onOpen = vi.fn();
    home({ line: line({ delayed: true, lastUpdated: "Last updated 2 min ago.", onOpen }), status: { kind: "stale" }, lastUpdated: "Last updated 2 min ago." });
    const button = screen.getByRole("button", { name: /^Danger\.\s?DOGE 1\.5% to liquidation, delayed\. Last updated 2 min ago\.$/ });
    expect(button.querySelector("span:not(.sr-only) > span:not(.sr-only)")?.textContent).toBe("DOGE 1.5% to liquidation, delayed");
    expect(screen.queryByRole("button", { name: "Add margin to DOGE" })).toBeNull();
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalled();
    expect(screen.getByText("Prices are delayed. Reconnecting.")).toBeTruthy();
    expect(screen.getByText("Last updated 2 min ago.")).toBeTruthy();
  });

  it("shows the error banner with Try again", () => {
    const onRetry = vi.fn();
    home({ status: { kind: "error", onRetry } });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("speaks once when the slot changes state, not on every figure", () => {
    const { rerender } = home({ line: line({ state: "caution", distance: "4.3%" }) });
    const region = () => screen.getAllByRole("status").find((n) => n.className.includes("sr-only"));
    const first = region()?.textContent;
    rerender(<HomeScreen markets={markets} rewards={rewardCards({})} account={{ available: DEMO_AVAILABLE, reservedForOrders: exact("0"), heldWhileChecking: exact("0"), marginInPositions: exact("420"), unrealisedPnL: exact("-78.39"), equity: exact("2291.75") }} onAction={() => {}} onTab={() => {}} onOpenMarket={() => {}} line={line({ state: "caution", distance: "4.2%" })} />);
    expect(region()?.textContent).toBe(first);
    rerender(<HomeScreen markets={markets} rewards={rewardCards({})} account={{ available: DEMO_AVAILABLE, reservedForOrders: exact("0"), heldWhileChecking: exact("0"), marginInPositions: exact("420"), unrealisedPnL: exact("-78.39"), equity: exact("2291.75") }} onAction={() => {}} onTab={() => {}} onOpenMarket={() => {}} line={line()} />);
    expect(region()?.textContent).toBe("DOGE long entered Danger. 1.5% to liquidation at $0.2118.");
  });
});

describe("events while away", () => {
  it("on Home the line takes the slot with what came back", () => {
    renderRoot({}, { symbol: "DOGE-USD", price: "0.2100", afterMs: 0 });
    wait(4000);
    const row = document.querySelector("[data-kind='away']");
    expect(row?.querySelector("span[aria-hidden='true']")?.textContent).toBe("DOGE liquidated · $0.00 back");
    expect(document.querySelector(".demo-banner")).toBeNull();
    tap("View");
    expect(screen.getByText(/was liquidated at \$0\.2118/)).toBeTruthy();
  });

  it("anywhere else a bottom banner holds until it is tapped", () => {
    renderRoot({}, { symbol: "SOL-USD", price: "200.70", afterMs: 2000 });
    tap("Markets");
    wait(3000);
    expect(document.querySelector(".demo-banner")?.textContent).toContain("SOL take profit filled at $200.64. $104.81 back to available.");
    wait(20_000);
    expect(document.querySelector(".demo-banner")).not.toBeNull();
    tap("Dismiss");
    wait(400);
    expect(document.querySelector(".demo-banner")).toBeNull();
  });

  it("with the app closed, Home shows the While you were away card instead", () => {
    renderRoot({ whileAway: true }, { symbol: "DOGE-USD", price: "0.2100", afterMs: 0 });
    wait(4000);
    expect(screen.getByText("While the app was closed, DOGE long was liquidated at $0.2118. $0.00 back to available.")).toBeTruthy();
    expect(document.querySelector("[data-kind='away']")).toBeNull();
    // The link reads "View"; its name says what opens.
    expect(screen.getByRole("button", { name: "View position" }).textContent).toBe("View");
  });

  it("the card's link names two or more positions as such", () => {
    const { container } = render(
      <HomeScreen
        markets={markets}
        account={accountSummary(DEMO_AVAILABLE, [])}
        rewards={rewardCards({})}
        onAction={() => {}}
        onTab={() => {}}
        onOpenMarket={() => {}}
        awayCard={{ text: "Two sentences.", count: 2, onView: () => {} }}
      />,
    );
    expect(within(container).getByRole("button", { name: "View positions" }).textContent).toBe("View");
  });
});

describe("Home with nothing available", () => {
  const home = (positions: typeof DEMO_POSITIONS) =>
    render(
      <HomeScreen
        markets={markets}
        account={accountSummary(exact("0"), positions.map((p) => snapshot(p, markets.get(p.marketSymbol)!.price, DEMO_RULES)))}
        rewards={rewardCards({})}
        onAction={() => {}}
        onTab={() => {}}
        onOpenMarket={() => {}}
      />,
    );
  const actions = () => within(screen.getByRole("list", { name: "Actions" })).getAllByRole("button").map((b) => b.textContent);

  it("with equity, keeps the three actions and says $0.00 available", () => {
    home(DEMO_POSITIONS);
    expect(screen.getByText("$0.00 available")).toBeTruthy();
    expect(actions()).toEqual(["Add funds", "Send", "Trade"]);
  });

  it("with no equity, offers only Add funds and no caption", () => {
    home([]);
    expect(screen.queryByText(/available$/)).toBeNull();
    expect(actions()).toEqual(["Add funds"]);
  });
});

describe("the ticket leaves room for the fee", () => {
  const review = () => screen.queryByRole("button", { name: "Review" }) as HTMLButtonElement | null;

  it("the last cent that fits goes through and leaves $0.00", () => {
    renderRoot();
    openSolTicket();
    for (const key of "1945.28") tap(key === "." ? "Decimal point" : key);
    expect(review()?.disabled).toBe(false);
    tap("Review");
    tap(/^Open long/);
    wait(1200);
    tap("Done");
    expect(screen.getByText("$0.00 available")).toBeTruthy();
  });

  it("when only the fee does not fit, says what the order needs and offers Add funds", () => {
    renderRoot();
    openSolTicket();
    keys("1950");
    expect(screen.getByText("You have $1,950.14 available. This order needs $1,954.88 with its fee. Add funds or lower the amount.")).toBeTruthy();
    expect(review()).toBeNull();
    tap("Add funds");
    expect(screen.getByRole("dialog", { name: "Add funds" })).toBeTruthy();
  });

  it("checks a limit order the same way", () => {
    renderRoot();
    openSolTicket();
    tap("Limit");
    keys("180");
    tap("Margin $0, type with the keypad");
    keys("1950");
    expect(screen.getByText(/This order needs \$1,954\.88 with its fee\./)).toBeTruthy();
    expect(review()).toBeNull();
  });
});

describe("a position that ends under its open sheet", () => {
  const dialog = () => document.querySelector("dialog[open]");

  it.each([
    ["Close", "Close"],
    ["Add margin", "Add margin"],
    ["Auto close", "Edit"],
  ])("takes %s with it: the next position opens with no sheet", (title, button) => {
    renderRoot({}, { symbol: "SOL-USD", price: "200.70", afterMs: 6000 });
    tap("Positions");
    tap(/SOL-USD/);
    tap(button);
    expect(within(dialog() as HTMLElement).getByRole("heading", { name: title })).toBeTruthy();
    for (let i = 0; i < 6; i += 1) wait(1000);
    // SOL closed at its take profit: the sheet is gone from the screen.
    expect(dialog()).toBeNull();
    tap("Back");
    tap(/DOGE-USD/);
    expect(screen.getByText("Recent activity")).toBeTruthy();
    expect(dialog()).toBeNull();
  });

  it("does not come back through Markets either, and the side panel names the screen", () => {
    const slot = document.body.appendChild(document.createElement("div"));
    renderRoot({ contextSlot: slot }, { symbol: "DOGE-USD", price: "0.2100", afterMs: 6000 });
    tap("Positions");
    tap(/DOGE-USD/);
    tap("Close");
    expect(slot.textContent).toContain("Close");
    for (let i = 0; i < 6; i += 1) wait(1000);
    expect(slot.textContent).not.toContain("Close");
    expect(slot.textContent).toContain("Position");
    tap("Browse markets");
    fireEvent.click(screen.getAllByRole("button", { name: /^ETH/ })[0]!);
    wait(600);
    tap(/ETH-USD.*to liquidation/);
    expect(screen.getByText("Recent activity")).toBeTruthy();
    expect(dialog()).toBeNull();
    slot.remove();
  });
});

describe("Long and Short on the ticket", () => {
  it("switches side keeping amount and leverage, recomputes, and clears Auto close with a notice", () => {
    renderRoot();
    openSolTicket();
    keys("70");
    expect(document.querySelector("main")?.textContent).toContain("19.5% to liquidation at $150.55");
    fireEvent.click(screen.getByRole("switch", { name: "Auto close" }));
    wait(600);
    fireEvent.click(within(screen.getByRole("group", { name: /Take profit return/ })).getByRole("button", { name: "+50%" }));
    tap("Set");
    fireEvent.click(screen.getByRole("radio", { name: "Short" }));
    wait(300);
    expect(document.querySelector("main")?.textContent).toContain("19.5% to liquidation at $223.47");
    expect(screen.getByText("Auto close cleared. Set it again for this short.")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Short" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText("You already have a SOL long. This opens a second position.")).toBeNull();
  });

  it("moves with the arrow keys, the selection following focus", () => {
    renderRoot();
    openSolTicket();
    const long = screen.getByRole("radio", { name: "Long" });
    long.focus();
    fireEvent.keyDown(long, { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Short" }).getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement?.textContent).toBe("Short");
  });
});

describe("pending writes", () => {
  function unknownOpen(resolve: "filled" | "rejected" | "notSent" | "stuck") {
    renderRoot({ orderAnswer: "unknown", resolve });
    openSolTicket();
    keys("70");
    tap("Review");
    tap(/^Open long/);
    wait(1200);
  }

  it("an unknown open holds $70.18, shows in Positions, blocks the same order, then resolves with a banner", () => {
    unknownOpen("filled");
    expect(screen.getByText("You can close this. It stays in Positions as Pending until it clears.")).toBeTruthy();
    fireEvent.click(within(document.querySelector("dialog[open]") as HTMLElement).getAllByRole("button", { name: "Close" })[0]!);
    wait(600);
    expect(screen.getByText("A SOL long like this one is still being checked. Wait until it clears.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Review" }) as HTMLButtonElement).disabled).toBe(true);
    tap("Back");
    tap("Positions");
    expect(screen.getByText("Checking this order · $70.18 held")).toBeTruthy();
    tap("Wallet");
    expect(screen.getByText("Held while checking")).toBeTruthy();
    expect(screen.getAllByText("$1,879.96").length).toBeGreaterThan(0);
    wait(8000);
    expect(document.querySelector(".demo-banner")?.textContent).toContain("SOL long opened after a delay.");
    tap("Positions");
    expect(screen.queryByText("Checking this order · $70.18 held")).toBeNull();
    expect(screen.getAllByRole("button").filter((b) => /SOL-USD/.test(b.textContent ?? "") && /to liquidation/.test(b.textContent ?? ""))).toHaveLength(2);
  });

  it("rejected releases the hold and writes a $0.00 history row", () => {
    unknownOpen("rejected");
    fireEvent.click(within(document.querySelector("dialog[open]") as HTMLElement).getAllByRole("button", { name: "Close" })[0]!);
    wait(600);
    tap("Back");
    tap("Positions");
    wait(8000);
    expect(document.querySelector(".demo-banner")?.textContent).toContain("SOL long not placed. Nothing was charged. $70.18 back to available.");
    expect(screen.getByText("Long not placed")).toBeTruthy();
  });

  it("a limit and its cancel that clear late write the same Wallet rows as when they are answered at once", () => {
    const rows = () => within(screen.getByRole("heading", { name: "USDC activity" }).parentElement as HTMLElement).getAllByRole("listitem").map((row) => row.textContent);
    renderRoot({ orderAnswer: "unknown" });
    openSolTicket();
    tap("Limit");
    keys("180");
    tap("Margin $0, type with the keypad");
    keys("70");
    tap("Review");
    tap(/^Place limit long/);
    wait(1200);
    fireEvent.click(within(document.querySelector("dialog[open]") as HTMLElement).getAllByRole("button", { name: "Close" })[0]!);
    wait(600);
    tap("Back");
    tap("Wallet");
    expect(rows()[0]).toContain("Funding");
    wait(8000);
    expect(screen.getAllByText("$1,880.14").length).toBeGreaterThan(0);
    expect(rows()[0]).toBe("Limit long placedSOL-USD 5X · Just now−$70.00Reserved");

    tap("Positions");
    tap(/^Cancel limit long/);
    tap("Cancel order");
    expect(screen.getByText("Checking your cancel")).toBeTruthy();
    tap("Wallet");
    expect(rows()[0]).toContain("Limit long placed");
    wait(8000);
    expect(screen.getAllByText("$1,950.14").length).toBeGreaterThan(0);
    expect(rows()[0]).toBe("Limit long cancelledSOL-USD 5X · Just now+$70.00To available");
    tap("Positions");
    expect(screen.getByText("Limit long cancelled")).toBeTruthy();
  });

  it("a cancel that clears after the order filled moves no money: the fill has its own Wallet row", () => {
    const before = { ...SEEDED, orders: [] };
    const pending = { id: "p", kind: "cancel", orderId: "gone", amount: exact("70"), startedAt: 0, held: exact("0"), status: "checking" } as const;
    expect(resolvedRow(before, pending, DEMO_RULES)).toBeUndefined();
  });

  const closeSheet = () => {
    fireEvent.click(within(document.querySelector("dialog[open]") as HTMLElement).getAllByRole("button", { name: "Close" })[0]!);
    wait(600);
  };
  const banner = () => document.querySelector(".demo-banner")?.textContent;

  it("a cancel that clears after its order filled says the order filled first", () => {
    renderRoot({ orderAnswer: "unknown", resolveAfterMs: 8000 }, { symbol: "SOL-USD", price: "179.90", afterMs: 40_000 });
    const started = Date.now();
    openSolTicket();
    tap("Limit");
    keys("180");
    tap("Margin $0, type with the keypad");
    keys("70");
    tap("Review");
    tap(/^Place limit long/);
    wait(1200);
    closeSheet();
    tap("Back");
    wait(8000);
    tap("Positions");
    while (Date.now() - started < 36_000) wait(200);
    tap(/^Cancel limit long/);
    tap("Cancel order");
    wait(6000);
    expect(screen.queryByText("Checking your cancel")).toBeNull();
    wait(3000);
    expect(banner()).toContain("Not cancelled. Your SOL limit long filled first.");
    // The fill charged its fee, so this row makes no claim about charges.
    expect(screen.getByText("Cancel not done").closest("li")?.textContent).toBe("Cancel not doneSOL-USD 5X · Just now$0.00");
    expect(screen.queryByText("Limit long cancelled")).toBeNull();
    tap("Wallet");
    expect(screen.getAllByText("$1,879.96").length).toBeGreaterThan(0);
  });

  it("margin that clears after a liquidation comes back, and says the position ended first", () => {
    renderRoot({ marginAnswer: "unknown", resolveAfterMs: 8000 }, { symbol: "DOGE-USD", price: "0.2100", afterMs: 9000 });
    tap("Positions");
    tap(/DOGE-USD/);
    tap("Add margin");
    tap("Reach Safe $50");
    tap("Add $50");
    wait(1200);
    closeSheet();
    for (let i = 0; i < 9; i += 1) wait(1000);
    expect(banner()).toContain("Margin not added. Your DOGE long ended first. $50.00 back to available.");
    tap("Back");
    expect(screen.getByText("Margin not added").closest("li")?.textContent).toContain("$0.00");
    tap("Wallet");
    expect(screen.getAllByText("$1,950.14").length).toBeGreaterThan(0);
  });

  it("a close that clears after the take profit adds nothing: that ending was already announced", () => {
    renderRoot({ closeAnswer: "unknown", resolve: "rejected", resolveAfterMs: 8000 }, { symbol: "SOL-USD", price: "200.70", afterMs: 9000 });
    tap("Positions");
    tap(/SOL-USD/);
    tap("Close");
    tap(/^Close 50%/);
    wait(1200);
    closeSheet();
    for (let i = 0; i < 9; i += 1) wait(1000);
    expect(banner()).toBeUndefined();
    tap("Back");
    expect(screen.queryByText("Close not done")).toBeNull();
    expect(screen.getByText("Take profit · long")).toBeTruthy();
  });

  it("a late full close says so without a share", () => {
    renderRoot({ closeAnswer: "unknown" });
    tap("Positions");
    tap(/SOL-USD/);
    tap("Close");
    tap("100%");
    tap(/^Close 100%/);
    wait(1200);
    closeSheet();
    tap("Back");
    expect(screen.getByText("Checking your close")).toBeTruthy();
    wait(8000);
    expect(banner()).toContain("Closed after a delay. $78.67 back to available.");
  });

  it("Review still open shows the outcome itself, with no banner", () => {
    unknownOpen("notSent");
    wait(8000);
    expect(screen.getByText("Order not sent. Nothing was charged. Check your connection.")).toBeTruthy();
    expect(document.querySelector(".demo-banner")).toBeNull();
  });

  it.each(["rejected", "notSent"] as const)("a limit that was %s, then tried again, is really placed", (resolve) => {
    renderRoot({ orderAnswer: "unknown", resolve });
    openSolTicket();
    tap("Limit");
    keys("180");
    tap("Margin $0, type with the keypad");
    keys("70");
    tap("Review");
    tap(/^Place limit long/);
    wait(1200);
    for (let i = 0; i < 8; i += 1) wait(1000);
    tap("Try again");
    wait(1200);
    expect(screen.getByText("Limit long placed")).toBeTruthy();
    tap("Done");
    tap("Positions");
    expect(screen.getByText("Opens at $180.00 · Margin $70.00")).toBeTruthy();
    tap("Wallet");
    expect(screen.getAllByText("$1,880.14").length).toBeGreaterThan(0);
    expect(screen.getByText("Reserved for orders")).toBeTruthy();
  });

  it("stuck reads Still checking at 20 s and keeps the hold", () => {
    unknownOpen("stuck");
    fireEvent.click(within(document.querySelector("dialog[open]") as HTMLElement).getAllByRole("button", { name: "Close" })[0]!);
    wait(600);
    tap("Back");
    tap("Positions");
    wait(20_000);
    expect(screen.getByText("Still checking. Do not place it again until this clears.")).toBeTruthy();
  });

  it("an unknown close pauses the position's writes and shows on its row", () => {
    renderRoot({ closeAnswer: "unknown" });
    tap("Positions");
    fireEvent.click(screen.getAllByRole("button", { name: /SOL-USD/ })[0]!);
    wait(600);
    tap("Close");
    fireEvent.click(screen.getByRole("button", { name: /^Close 50%/ }));
    wait(1200);
    expect(screen.getByText("You can close this. The position shows Pending until it clears.")).toBeTruthy();
    fireEvent.click(within(document.querySelector("dialog[open]") as HTMLElement).getAllByRole("button", { name: "Close" })[0]!);
    wait(600);
    expect(screen.getByText("Checking your close. Changes to this position are paused until it clears.")).toBeTruthy();
    const footer = document.querySelector("footer");
    expect(within(footer as HTMLElement).getAllByRole("button").every((b) => b.getAttribute("aria-disabled") === "true")).toBe(true);
    tap("Back");
    expect(screen.getByText("Checking your 50% close")).toBeTruthy();
    wait(8000);
    expect(document.querySelector(".demo-banner")?.textContent).toContain("Closed 50% after a delay. $39.33 back to available.");
  });

  it("an unknown send stays in Wallet, holds $251.00 and blocks the same send", () => {
    renderRoot({ sendOutcome: "unknown" });
    tap("Send");
    keys("250");
    tap("Continue");
    fireEvent.change(screen.getByLabelText(/address$/), { target: { value: "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e" } });
    tap("Continue");
    tap("Send $250");
    wait(3000);
    tap("View wallet");
    expect(screen.getByText("Sending USDC")).toBeTruthy();
    expect(screen.getByText("To 0x8f3C…A91e · Checking")).toBeTruthy();
    expect(screen.getAllByText("$1,699.14").length).toBeGreaterThan(0);
    tap("Send");
    keys("250");
    tap("Continue");
    fireEvent.change(screen.getByLabelText(/address$/), { target: { value: "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e" } });
    expect(screen.getByText("A $250.00 send to 0x8f3C…A91e is still being checked. Wait until it clears.")).toBeTruthy();
  });

  it("an unknown add funds credits nothing until it clears", () => {
    renderRoot({ addFundsOutcome: "unknown" });
    tap("Wallet");
    tap("Add funds");
    tap("$500");
    tap("Add $500");
    wait(1000);
    expect(screen.getByText("We could not confirm this. The funds may have been added. Checking your balance.")).toBeTruthy();
    tap("View wallet");
    expect(screen.getByText("Adding USDC")).toBeTruthy();
    wait(8000);
    expect(document.querySelector(".demo-banner")?.textContent).toContain("$500.00 added after a delay.");
  });
});

describe("Review while the ticket behind it changes", () => {
  it("shows the result of an order that takes more than half of available", () => {
    renderRoot();
    openSolTicket();
    keys("1700");
    tap("Review");
    tap("Open long · $1,700");
    expect(screen.getByRole("button", { name: /Opening long/ })).toBeTruthy();
    wait(1200);
    expect(screen.getByText("Long SOL opened")).toBeTruthy();
    tap("Done");
    expect(onHome()).toBe(true);
  });

  it("keeps an unknown order on Review while its hold leaves too little for another", () => {
    renderRoot({ orderAnswer: "unknown" });
    openSolTicket();
    keys("1700");
    tap("Review");
    tap("Open long · $1,700");
    wait(1200);
    expect(screen.getByText("We could not confirm this order. It may have opened. Checking your positions.")).toBeTruthy();
    wait(8000);
    expect(screen.getByText("Long SOL opened after a delay")).toBeTruthy();
  });

  it("stops an order the price made invalid, and says why", () => {
    renderRoot({}, { symbol: "SOL-USD", price: "191.00", afterMs: 20_000 });
    openSolTicket();
    keys("70");
    fireEvent.click(screen.getByRole("switch", { name: "Auto close" }));
    wait(600);
    tap("+10%");
    tap("Set");
    tap("Review");
    expect((screen.getByRole("button", { name: "Open long · $70" }) as HTMLButtonElement).disabled).toBe(false);
    wait(20_000);
    const dialog = document.querySelector("dialog[open]") as HTMLElement;
    expect(within(dialog).getByText("A take profit on a long must be above the current price, $191.00. Edit Auto close.")).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Accept new price" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
