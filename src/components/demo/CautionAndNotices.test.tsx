// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as AmountInput from "@/core/amountInput";
import type { RestingOrder } from "@/core/account";
import { exact, ZERO } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { seededHistory } from "@/core/history";
import { createMarketData } from "@/core/live";
import type { PositionSnapshot } from "@/core/position";
import { accountSummary, snapshot } from "@/core/position";
import { orderPreview } from "@/core/ticket";
import { AddMarginSheet } from "./AddMarginSheet";
import { CloseSheet } from "./CloseSheet";
import { ConfirmationBanner } from "./ConfirmationBanner";
import type { HomeLine } from "./HomeScreen";
import { HomeScreen } from "./HomeScreen";
import { rewardCards } from "@/core/rewards";
import { PositionDetail } from "./PositionDetail";
import { PositionsScreen } from "./PositionsScreen";
import { SendSheet } from "./SendSheet";
import { TicketScreen } from "./TicketScreen";
import { WalletScreen } from "./WalletScreen";

/** Caution with its threshold, reserved margin, chips, banners and the copy around them. */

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

const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));
const [solPosition, ethPosition, dogePosition] = DEMO_POSITIONS;
if (!solPosition || !ethPosition || !dogePosition) throw new Error("demo positions");
const sol = snapshot(solPosition, exact("187.01"), DEMO_RULES);
const eth = snapshot(ethPosition, exact("3790.12"), DEMO_RULES);
const doge = snapshot(dogePosition, exact("0.2214"), DEMO_RULES);
const snapshots: PositionSnapshot[] = [sol, eth, doge];
const account = accountSummary(DEMO_AVAILABLE, snapshots);
const now = 1_700_000_000_000;

const keys = (text: string) => {
  for (const key of text) fireEvent.click(screen.getByRole("button", { name: key === "<" ? "Delete" : key }));
};

function solLimit(margin = "70"): RestingOrder {
  const market = markets.get("SOL-USD");
  if (!market) throw new Error("SOL");
  const preview = orderPreview(
    {
      market: { symbol: market.symbol, baseAsset: market.baseAsset, name: market.name, price: market.price, change24h: ZERO, maxLeverage: 25 },
      direction: "long",
      kind: { type: "limit", price: exact("180") },
      amountMode: "margin",
      leverage: 5,
      autoClose: {},
    },
    exact(margin),
    DEMO_RULES,
  );
  return { id: "order-1", preview };
}

function renderPositions(props: Partial<Parameters<typeof PositionsScreen>[0]> = {}) {
  const onCancelOrder = vi.fn();
  render(
    <PositionsScreen
      snapshots={snapshots}
      account={account}
      orders={[]}
      history={seededHistory(now)}
      now={now}
      onOpenPosition={() => {}}
      onCancelOrder={onCancelOrder}
      onTab={() => {}}
      onNewTrade={() => {}}
      status={undefined}
      {...props}
    />,
  );
  return onCancelOrder;
}

describe("Home", () => {
  const riskLine = (state: "caution" | "danger", distance: string, onAction: () => void = () => {}): HomeLine => ({
    kind: "risk",
    state,
    ticker: "DOGE",
    side: "long",
    distance,
    liquidation: "$0.2118",
    threshold: "under 5% to liquidation",
    delayed: false,
    onAction,
    onOpen: () => {},
  });
  const home = (line?: HomeLine, summary = account) =>
    render(<HomeScreen markets={markets} rewards={rewardCards({})} account={summary} onAction={() => {}} onTab={() => {}} onOpenMarket={() => {}} line={line} />);

  it("shows the available balance under total equity, and hides it at $0", () => {
    home();
    expect(screen.getByText("$2,291.75")).toBeTruthy();
    expect(screen.getByText("$1,950.14 available")).toBeTruthy();
    cleanup();
    home(undefined, accountSummary(ZERO, []));
    expect(screen.queryByText(/available$/)).toBeNull();
  });

  it("shows Caution as one grey line with View and no triangle", () => {
    const onAction = vi.fn();
    const { container } = home(riskLine("caution", "4.3%", onAction));
    const line = container.querySelector<HTMLElement>("[data-state='caution']");
    if (!line) throw new Error("no Caution line");
    expect(line.querySelector("[aria-hidden='true']")?.textContent).toBe("DOGE 4.3% to liquidation");
    expect(line.querySelector(".demo-icon")).toBeNull();
    expect(line.querySelector(".type-wide-label")?.className).toContain("text-text-secondary");
    fireEvent.click(within(line).getByRole("button", { name: "View DOGE" }));
    expect(onAction).toHaveBeenCalled();
  });

  it("keeps the triangle and Add margin for Danger", () => {
    const { container } = home(riskLine("danger", "1.5%"));
    const line = container.querySelector<HTMLElement>("[data-state='danger']");
    expect(line?.querySelector("svg, .demo-icon")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Add margin to DOGE" })).toBeTruthy();
  });

  it("sets a long name in the narrower cut, so Add margin stays on its row", () => {
    const words = (ticker: string) => {
      cleanup();
      const { container } = home({ ...riskLine("danger", "1.5%"), ticker } as HomeLine);
      return container.querySelector("[data-state='danger'] .type-wide-label")?.classList.contains("demo-line-narrow");
    };
    expect(words("DOGE")).toBe(false);
    expect(words("PENGU")).toBe(true);
  });
});

describe("Caution label with its threshold", () => {
  it("says the short threshold on the row, set by the distance floor", () => {
    renderPositions();
    // On its own line under the figure; read as "· Caution · under 5%".
    expect(screen.getByText("Caution · under 5%").textContent).toBe("· Caution · under 5%");
    expect(screen.getByRole("button", { name: /4\.3% to liquidation at \$0\.2118/ })).toBeTruthy();
  });

  it("says the short buffer threshold when the loss set it", () => {
    // SOL at $155.80: 5.7% to liquidation, buffer 25.2%, Caution by the buffer.
    const solCaution = snapshot(solPosition, exact("155.80"), DEMO_RULES);
    renderPositions({ snapshots: [solCaution], account: accountSummary(DEMO_AVAILABLE, [solCaution]) });
    expect(screen.getByText("Caution · over half lost").textContent).toBe("· Caution · over half lost");
  });

  it("says it on the position detail, with no repeated reason line", () => {
    render(
      <PositionDetail
        snapshot={doge}
        closed={undefined}
        fundingRatePerHour={undefined}
        activity={[]}
        now={now}
        onBack={() => {}}
        onAddMargin={() => {}}
        onClose={() => {}}
        onEditAutoClose={() => {}}
        chart={{ status: "ready", points: { minute: [], hour: [], day: [] }, high24h: undefined }}
        onRetryChart={() => {}}
        status={undefined}
      />,
    );
    const card = screen.getByRole("region", { name: "Distance to liquidation" });
    expect(card.textContent).toContain("Caution · under 5%");
    expect(card.textContent).not.toContain("Under 5% from liquidation.");
  });
});

describe("Reserved for orders (limit keeps equity)", () => {
  it("shows the reserved row on Wallet while a limit rests, with equity unchanged", () => {
    const withOrder = accountSummary(exact("1880.14"), snapshots, exact("70"));
    render(<WalletScreen account={withOrder} history={[]} onAddFunds={() => {}} onSend={() => {}} onTab={() => {}} onNewTrade={() => {}} />);
    const balance = screen.getByRole("region", { name: "Balance" });
    expect(within(balance).getByText("Reserved for orders")).toBeTruthy();
    expect(within(balance).getByText("$70.00")).toBeTruthy();
    expect(within(balance).getByText("$1,880.14")).toBeTruthy();
    expect(within(balance).getByText("$2,291.75")).toBeTruthy();
  });

  it("has no reserved row when nothing rests", () => {
    render(<WalletScreen account={account} history={[]} onAddFunds={() => {}} onSend={() => {}} onTab={() => {}} onNewTrade={() => {}} />);
    expect(screen.queryByText("Reserved for orders")).toBeNull();
  });
});

describe("Cancel a limit order", () => {
  it("asks first; Keep changes nothing, Cancel order cancels", () => {
    const onCancelOrder = renderPositions({ orders: [solLimit()] });
    fireEvent.click(screen.getByRole("button", { name: /^Cancel limit long on SOL-USD/ }));
    const dialog = screen.getByRole("alertdialog", { name: "Cancel this order?" });
    expect(within(dialog).getByText("$70.00 margin returns to available.")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Keep");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep" }));
    expect(onCancelOrder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Cancel limit long on SOL-USD/ }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel order" }));
    expect(onCancelOrder).toHaveBeenCalledWith("order-1");
  });
});

describe("Second position in one market", () => {
  it("tells the rows apart with entry and time", () => {
    const second = snapshot({ ...solPosition, id: "opened-1", entryPrice: exact("187.01") }, exact("187.01"), DEMO_RULES);
    const all = [sol, second];
    renderPositions({
      snapshots: all,
      account: accountSummary(DEMO_AVAILABLE, all),
      openedAt: new Map([
        [solPosition.id, now - 2 * 3_600_000],
        ["opened-1", now],
      ]),
    });
    expect(screen.getByText("Entry $182.40 · 2h ago")).toBeTruthy();
    expect(screen.getByText("Entry $187.01 · Just now")).toBeTruthy();
  });

  it("says so on the ticket and again on Review", () => {
    const market = markets.get("SOL-USD");
    if (!market) throw new Error("SOL");
    render(
      <TicketScreen
        market={market}
        available={DEMO_AVAILABLE}
        initialDirection="long"
        initialLeverage={5}
        onBack={() => {}}
        onAddFunds={() => {}}
        onLeverageChosen={() => {}}
        answer="filled"
        onAnswered={() => {}}
        onOpened={() => {}}
        onDone={() => {}}
        onView={() => {}}
        stale={false}
        openSides={new Map([["SOL-USD:long", 1]])}
      />,
    );
    keys("70");
    expect(screen.getAllByText("This opens a second SOL long.")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getAllByText("This opens a second SOL long.")).toHaveLength(2);
  });
});

describe("Limit price: the first key replaces the prefill", () => {
  it("replaces the selected value on the first digit; Delete edits it", () => {
    const filled = { ...AmountInput.amountInput(7, 6), text: "187.01" };
    expect(AmountInput.pressSelected(filled, { type: "digit", digit: 1 }, true).state.text).toBe("1");
    expect(AmountInput.pressSelected(filled, { type: "decimalSeparator" }, true).state.text).toBe("0.");
    expect(AmountInput.pressSelected(filled, { type: "delete" }, true).state.text).toBe("187.0");
    expect(AmountInput.pressSelected(filled, { type: "digit", digit: 1 }, false).state.text).toBe("187.011");
  });

  it("works from the ticket keypad", () => {
    const market = markets.get("SOL-USD");
    if (!market) throw new Error("SOL");
    render(
      <TicketScreen
        market={market}
        available={DEMO_AVAILABLE}
        initialDirection="long"
        initialLeverage={5}
        onBack={() => {}}
        onAddFunds={() => {}}
        onLeverageChosen={() => {}}
        answer="filled"
        onAnswered={() => {}}
        onOpened={() => {}}
        onDone={() => {}}
        onView={() => {}}
        stale={false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Limit" }));
    const field = screen.getByLabelText("Limit price") as HTMLInputElement;
    expect(field.value).toBe("$186.07");
    keys("180");
    expect(field.value).toBe("$180");
    expect(screen.getByText("Opens if SOL reaches $180.00")).toBeTruthy();
  });
});

describe("Effective leverage and the Add margin chips", () => {
  it("offers Clear warning $50 on the DOGE Caution, fills it, and typing clears the chip", () => {
    render(<AddMarginSheet open snapshot={doge} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: /Leave Danger/ })).toBeNull();
    const chip = screen.getByRole("button", { name: "Clear warning $50" });
    fireEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Add $50" })).toBeTruthy();
    expect(screen.getByText("10X")).toBeTruthy();
    expect(screen.getByText("8X")).toBeTruthy();
    keys("<");
    expect(chip.getAttribute("aria-pressed")).toBe("false");
  });

  it("offers Leave Danger $13 and Clear warning $67 on the SOL danger scenario", () => {
    const danger = snapshot(solPosition, exact("150.80"), DEMO_RULES);
    render(<AddMarginSheet open snapshot={danger} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Leave Danger $13" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear warning $67" })).toBeTruthy();
  });

  it("ends on a result that says what it changed", () => {
    vi.useFakeTimers();
    const onAdded = vi.fn();
    render(<AddMarginSheet open snapshot={doge} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={onAdded} onClose={() => {}} />);
    keys("50");
    fireEvent.click(screen.getByRole("button", { name: "Add $50" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(onAdded).toHaveBeenCalledTimes(1);
    expect(document.getElementById("add-margin-said")?.textContent).toBe("$50.00 added. Liquidation now $0.2060. PnL in dollars stays the same.");
    expect(screen.queryByText(/Return is now measured/)).toBeNull();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("shows the effective leverage on the row, and the return on the margin now", () => {
    const topped = snapshot({ ...dogePosition, margin: exact("250") }, exact("0.2214"), DEMO_RULES);
    renderPositions({ snapshots: [topped], account: accountSummary(DEMO_AVAILABLE, [topped]) });
    expect(screen.getByText("Long 8X")).toBeTruthy();
    expect(screen.getByText("−43.08%")).toBeTruthy();
  });
});

describe("Confirmation banners", () => {
  it("shows one line, then leaves after 4 seconds", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<ConfirmationBanner confirmation={{ text: "Order cancelled. $70.00 back to available.", key: 1 }} onDone={onDone} />);
    act(() => vi.advanceTimersByTime(20));
    expect(screen.getByRole("status").textContent).toBe("Order cancelled. $70.00 back to available.");
    act(() => vi.advanceTimersByTime(4000));
    act(() => vi.advanceTimersByTime(200));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("leaves on a tap", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<ConfirmationBanner confirmation={{ text: "Auto close set.", key: 1 }} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    act(() => vi.advanceTimersByTime(200));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("History wording", () => {
  it("never truncates a title and keeps the time whole", () => {
    renderPositions();
    const title = screen.getByText("Opened short");
    expect(title.className).not.toContain("truncate");
    const time = screen.getByText("· 1d ago");
    expect(time.className).toContain("shrink-0");
    expect(time.previousElementSibling?.className).toContain("truncate");
  });
});

describe("Close sheet money back", () => {
  it("says what goes back to available under the amount", () => {
    render(<CloseSheet open snapshot={sol} base="SOL" rules={DEMO_RULES} answer="done" onAnswered={() => {}} onClosed={() => {}} onClose={() => {}} />);
    expect(screen.getByText("Back to available $39.33")).toBeTruthy();
  });
});

describe("Send: one Arbitrum line, and the sent amount leads", () => {
  const ADDRESS = "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e";

  it("says what the address must accept, reviews the whole address, and leads with the sent amount", () => {
    vi.useFakeTimers();
    render(<SendSheet open available={DEMO_AVAILABLE} outcome="sent" onClose={() => {}} onSent={() => {}} />);
    keys("250");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      screen.getByText(
        "Send only to an address that accepts USDC on Arbitrum, or the funds can be lost. Sends cannot be reversed.",
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/address$/), { target: { value: ADDRESS } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "Review" })).toBeTruthy();
    expect(screen.getByText(ADDRESS)).toBeTruthy();
    expect(screen.queryByText(/^Tap the address|^Amount$/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send $250" }));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole("heading", { name: "USDC sent" })).toBeTruthy();
    expect(screen.getByText("$250.00").className).toContain("type-wide-balance");
  });
});
