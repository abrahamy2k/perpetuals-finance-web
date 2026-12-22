// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { exact } from "@/core/decimal";
import { createMarketData, gainersAndLosers } from "@/core/live";
import { accountSummary, snapshot } from "@/core/position";
import { payReward, rewardCards } from "@/core/rewards";
import { HomeScreen } from "./HomeScreen";

afterEach(cleanup);

const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));
const account = accountSummary(
  DEMO_AVAILABLE,
  DEMO_POSITIONS.map((p) => snapshot(p, markets.get(p.marketSymbol)?.price ?? exact("1"), DEMO_RULES)),
);

function renderHome(rewards = rewardCards({})) {
  const props = { onAction: vi.fn(), onTab: vi.fn(), onOpenMarket: vi.fn() };
  render(<HomeScreen markets={markets} account={account} rewards={rewards} {...props} />);
  return props;
}

describe("home", () => {
  it("opens the full Markets tab from View all", () => {
    const { onTab } = renderHome();
    fireEvent.click(screen.getByRole("button", { name: "View all markets" }));
    expect(onTab).toHaveBeenCalledWith("markets");
  });

  it("shows the rewards as a carousel and opens a reward's market", () => {
    const { onOpenMarket } = renderHome();
    const carousel = screen.getByRole("group", { name: "Rewards" });
    expect(carousel.getAttribute("aria-roledescription")).toBe("carousel");
    expect(within(carousel).getAllByRole("button")).toHaveLength(4);
    fireEvent.click(within(carousel).getByRole("button", { name: /Trade DOT/ }));
    expect(onOpenMarket).toHaveBeenCalledWith("DOT-USD");
  });

  it("reads Paid on a paid card, which keeps its amount, its place and its market", () => {
    const paid = payReward({ available: DEMO_AVAILABLE, positions: [], orders: [] }, "XRP-USD", "opened-1");
    const { onOpenMarket } = renderHome(rewardCards(paid));
    const cards = within(screen.getByRole("group", { name: "Rewards" })).getAllByRole("button");
    expect(cards).toHaveLength(4);
    const first = cards[0];
    if (!first) throw new Error("no card");
    expect(first).toBe(screen.getByRole("button", { name: "+5 USDC Paid for trading XRP" }));
    fireEvent.click(first);
    expect(onOpenMarket).toHaveBeenCalledWith("XRP-USD");
    expect(screen.queryByText("Trade XRP")).toBeNull();
    // The card keeps the width of its condition, so its neighbours do not move.
    expect(screen.getByText("Paid").parentElement?.dataset.reserve).toBe("Trade XRP");
    expect(screen.getByText("Trade JUP")).toBeTruthy();
  });

  it("names every Home market as Markets does", () => {
    renderHome();
    for (const symbol of ["BTC-USD", "ETH-USD", "XRP-USD", "SOL-USD", "DOGE-USD", "TRX-USD", "LTC-USD"]) {
      const market = markets.get(symbol);
      if (!market) throw new Error(symbol);
      expect(screen.getAllByText(market.name).length, symbol).toBeGreaterThan(0);
    }
    expect(screen.getByText("Dogecoin")).toBeTruthy();
  });

  it("lists SUI, AVAX and NEAR as top gainers and RENDER, LDO and TIA as top losers", () => {
    const { gainers, losers } = gainersAndLosers([...markets.values()]);
    expect(gainers.map((m) => m.baseAsset)).toEqual(["SUI", "AVAX", "NEAR"]);
    expect(losers.map((m) => m.baseAsset)).toEqual(["RENDER", "LDO", "TIA"]);
  });
});
