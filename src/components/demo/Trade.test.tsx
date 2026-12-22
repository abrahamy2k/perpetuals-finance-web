// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { DEMO_AVAILABLE } from "@/core/demoData";
import { dollars } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import { createMarketData } from "@/core/live";
import { AddFundsSheet } from "./AddFundsSheet";
import { Keypad } from "./Keypad";
import { searchMarkets, topMovers } from "./MarketPicker";
import type { VenueAnswer } from "@/core/orderAnswer";
import { TicketScreen } from "./TicketScreen";

const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));

function market(symbol: string): LiveMarket {
  const found = markets.get(symbol);
  if (!found) throw new Error(symbol);
  return found;
}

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
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function type(keys: string) {
  for (const key of keys) fireEvent.click(screen.getByRole("button", { name: key === "<" ? "Delete" : key }));
}

/** The inline note; the amount itself is an <output>, which is also a status. */
function note() {
  return screen.getAllByRole("status").find((element) => element.tagName === "P")?.textContent;
}

function setupTicket(available = DEMO_AVAILABLE, answer: VenueAnswer = "filled") {
  const onAddFunds = vi.fn();
  const onLeverageChosen = vi.fn();
  const onOpened = vi.fn();
  render(
    <TicketScreen
      market={market("SOL-USD")}
      available={available}
      initialDirection="long"
      initialLeverage={5}
      onBack={() => {}}
      onAddFunds={onAddFunds}
      onLeverageChosen={onLeverageChosen}
      answer={answer}
      onAnswered={() => {}}
      onOpened={onOpened}
      onDone={() => {}}
      onView={() => {}}
      stale={false}
    />,
  );
  return { onAddFunds, onLeverageChosen, onOpened };
}

describe("market picker", () => {
  it("searches by ticker or name and ranks movers by the size of the move", () => {
    const list = [...markets.values()];
    expect(searchMarkets(list, "sol").map((m) => m.symbol)).toEqual(["SOL-USD"]);
    expect(searchMarkets(list, "Pudgy").map((m) => m.symbol)).toEqual(["PENGU-USD"]);
    expect(searchMarkets(list, "  ")).toEqual([]);
    const movers = topMovers(list, ["SOL-USD"]);
    expect(movers).toHaveLength(4);
    expect(movers.some((m) => m.symbol === "SOL-USD")).toBe(false);
    const sizes = movers.map((m) => m.change24h?.abs().toNumber() ?? 0);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(movers.map((m) => m.baseAsset)).toEqual(["SUI", "RENDER", "LDO", "AVAX"]);
  });
});

describe("keypad", () => {
  it("draws the letters of the system keypad and keeps each key's name to its digit", () => {
    const onPress = vi.fn();
    render(<Keypad onPress={onPress} />);
    const keys = screen.getAllByRole("button");
    expect(keys.map((key) => key.textContent)).toEqual(["1", "2ABC", "3DEF", "4GHI", "5JKL", "6MNO", "7PQRS", "8TUV", "9WXYZ", ".", "0", ""]);
    fireEvent.click(screen.getByRole("button", { name: "7" }));
    expect(onPress).toHaveBeenCalledWith({ type: "digit", digit: 7 });
    expect(screen.getByRole("button", { name: "Decimal point" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  });
});

describe("order ticket", () => {
  it("asks for an amount, then shows the liquidation line", () => {
    setupTicket();
    expect(screen.getByText("$1,950.14 available")).toBeTruthy();
    type("70");
    expect(screen.getByText(/19\.5%/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Size \$350\.00/ })).toBeTruthy();
  });

  it("says when the margin is under the minimum or above available", () => {
    const { onAddFunds } = setupTicket();
    type("5");
    expect(note()).toBe("The smallest margin is $10.00.");
    type("<2500");
    expect(note()).toBe("You have $1,950.14 available. Add funds or lower the amount.");
    fireEvent.click(screen.getAllByRole("button", { name: "Add funds" }).at(-1) as HTMLElement);
    expect(onAddFunds).toHaveBeenCalled();
  });

  it("warns at high leverage from the sheet and remembers the choice", () => {
    const { onLeverageChosen } = setupTicket();
    type("70");
    fireEvent.click(screen.getByRole("button", { name: "Leverage 5X, change" }));
    fireEvent.click(screen.getByRole("button", { name: "Max, 25X" }));
    // The ticket behind the sheet follows the ruler before Done.
    const behind = document.querySelector("main#main");
    expect(behind?.textContent).toContain("3.5% to liquidation at $180.47");
    expect(behind?.textContent).toContain("$180.47");
    expect(behind?.textContent).toContain("25X");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onLeverageChosen).toHaveBeenCalledWith(25);
    expect(note()).toBe("At 25X, a 3.5% drop liquidates this position.");
  });

  it("switches to typing size and keeps the order", () => {
    setupTicket();
    type("70");
    fireEvent.click(screen.getByRole("button", { name: /^Size \$350\.00/ }));
    expect(screen.getByRole("button", { name: /^Margin \$70\.00/ })).toBeTruthy();
    expect(screen.getAllByText("$350").length).toBeGreaterThan(0);
  });

  it("restores the chosen leverage when the sheet closes without Done", () => {
    setupTicket();
    type("70");
    fireEvent.click(screen.getByRole("button", { name: "Leverage 5X, change" }));
    fireEvent.click(screen.getByRole("button", { name: "Max, 25X" }));
    expect(screen.getByRole("button", { name: "Leverage 25X, change", hidden: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Leverage 5X, change" })).toBeTruthy();
  });

  it("puts Long and Short at the top, Long chosen, and states the price", () => {
    setupTicket();
    const side = screen.getByRole("radiogroup", { name: "Side" });
    expect(within(side).getByRole("radio", { name: "Long" }).getAttribute("aria-checked")).toBe("true");
    expect(within(side).getByRole("radio", { name: "Short" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull();
    expect(screen.getByText(/^\$187\.01$/)).toBeTruthy();
  });
});

describe("review and result", () => {
  it("reviews, opens the position and shows its real figures", () => {
    vi.useFakeTimers();
    const { onOpened } = setupTicket();
    expect(screen.getByRole("button", { name: "Review" }).hasAttribute("disabled")).toBe(true);
    type("70");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("You can lose your full $70.00 margin on this position, quickly. Prices and funding change all the time.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open long · $70" }));
    expect(screen.getByRole("button", { name: "Opening long…" }).hasAttribute("disabled")).toBe(true);
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("Long SOL opened")).toBeTruthy();
    expect(screen.getByText("Entry price")).toBeTruthy();
    expect(onOpened).toHaveBeenCalledTimes(1);
    expect(onOpened.mock.calls[0]?.[0].type).toBe("positionOpened");
  });

  it("charges nothing when the order is not placed, and a retry opens it", () => {
    vi.useFakeTimers();
    const { onOpened } = setupTicket(DEMO_AVAILABLE, "rejected");
    type("70");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Open long · $70" }));
    act(() => vi.advanceTimersByTime(1200));
    expect(note()).toBe("Not placed. Nothing was charged. SOL moved more than 0.5% before it filled.");
    expect(onOpened).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("Long SOL opened")).toBeTruthy();
  });

  it("keeps checking when the answer is unknown, then reports it opened after a delay", () => {
    vi.useFakeTimers();
    setupTicket(DEMO_AVAILABLE, "unknown");
    type("70");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Open long · $70" }));
    act(() => vi.advanceTimersByTime(1200));
    expect(note()).toBe("We could not confirm this order. It may have opened. Checking your positions.");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByText("You can close this. It stays in Positions as Pending until it clears.")).toBeTruthy();
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText("Long SOL opened after a delay")).toBeTruthy();
  });
});

describe("limit orders and auto close", () => {
  it("places a limit long at the typed price", () => {
    vi.useFakeTimers();
    const { onOpened } = setupTicket();
    fireEvent.click(screen.getByRole("button", { name: "Limit" }));
    const field = screen.getByLabelText("Limit price") as HTMLInputElement;
    expect(field.value).toMatch(/^\$\d/);
    for (let i = 0; i < 8; i += 1) fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: /^Margin \$0, type with the keypad/ }));
    // Emptied and left, it goes back to where it starts.
    expect(field.value).toMatch(/^\$\d/);
    type("70");
    fireEvent.focus(field);
    for (const key of "180") fireEvent.keyDown(field, { key });
    expect(screen.getByText("Opens if SOL reaches $180.00")).toBeTruthy();
    expect(screen.getByText(/144\.90/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Place limit long · $70" }));
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("Limit long placed")).toBeTruthy();
    expect(screen.getByText("19.5% to liquidation from $180.00")).toBeTruthy();
    expect(onOpened.mock.calls[0]?.[0].type).toBe("limitOrderPlaced");
  });

  it("sets take profit and stop loss from returns, and refuses a stop loss past liquidation", async () => {
    setupTicket();
    type("70");
    fireEvent.click(screen.getByRole("switch", { name: "Auto close" }));
    fireEvent.click(screen.getByRole("button", { name: "+50%" }));
    fireEvent.focus(screen.getByLabelText("Stop loss price"));
    fireEvent.click(screen.getByRole("button", { name: "−25%" }));
    expect(screen.getByText(/\+\$35\.00 before fees/)).toBeTruthy();
    expect(screen.getByText(/−\$17\.50 before fees/)).toBeTruthy();
    const stopLoss = screen.getByLabelText("Stop loss price");
    fireEvent.focus(stopLoss);
    for (let i = 0; i < 8; i += 1) fireEvent.keyDown(stopLoss, { key: "Backspace" });
    for (const key of "100") fireEvent.keyDown(stopLoss, { key });
    expect(screen.getByText(/^This position is liquidated at \$[\d.]+, before this stop loss\. Set it above \$[\d.]+\.$/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "−25%" }));
    fireEvent.click(screen.getByRole("button", { name: "Set" }));
    expect(screen.getByRole("switch", { name: "Auto close" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    // The Auto close sheet plays its exit before it unmounts.
    await waitFor(() => expect(screen.getByText("Take profit")).toBeTruthy());
    expect(screen.getByText("Stop loss")).toBeTruthy();
  });
});

describe("add funds", () => {
  it("adds the chosen preset and closes", () => {
    vi.useFakeTimers();
    const onAdded = vi.fn();
    const onClose = vi.fn();
    render(<AddFundsSheet open available={DEMO_AVAILABLE} outcome="added" onAdded={onAdded} onClose={onClose} />);
    // No preset is chosen for the person: the button waits for an amount.
    expect(screen.getByRole("button", { name: "Add funds" }).hasAttribute("disabled")).toBe(true);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.getByText("$1,950.14 available")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "$500" }));
    expect(screen.getByText("Available after adding $2,450.14")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add $500" }));
    expect(screen.getByRole("button", { name: "Adding $500…" }).hasAttribute("disabled")).toBe(true);
    act(() => vi.advanceTimersByTime(900));
    expect(onAdded.mock.calls.map(([amount]) => dollars(amount))).toEqual(["$500.00"]);
    expect(onClose).toHaveBeenCalled();
  });

  it("stops at the cap and reports a failure with nothing charged", () => {
    vi.useFakeTimers();
    const onAdded = vi.fn();
    const onFailed = vi.fn();
    render(<AddFundsSheet open available={exact("9500")} outcome="failed" onFailed={onFailed} onAdded={onAdded} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "$1,000" }));
    expect(note()).toBe("Available can be at most $10,000.00. You can add up to $500.00.");
    expect(screen.getByRole("button", { name: "Add $1,000" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "$100" }));
    fireEvent.click(screen.getByRole("button", { name: "Add $100" }));
    act(() => vi.advanceTimersByTime(900));
    expect(screen.getByText("Not added. Nothing was charged. Try again.")).toBeTruthy();
    expect(onFailed).toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
  });
});
