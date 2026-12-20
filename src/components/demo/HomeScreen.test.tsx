// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { exact } from "@/core/decimal";
import { createMarketData, gainersAndLosers } from "@/core/live";
import { accountSummary, snapshot } from "@/core/position";
import { HomeScreen } from "./HomeScreen";

afterEach(cleanup);

const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));
const account = accountSummary(
  DEMO_AVAILABLE,
  DEMO_POSITIONS.map((p) => snapshot(p, markets.get(p.marketSymbol)?.price ?? exact("1"), DEMO_RULES)),
);

function renderHome() {
  const props = { onAction: vi.fn(), onTab: vi.fn(), onOpenMarket: vi.fn() };
  render(<HomeScreen markets={markets} account={account} {...props} />);
  return props;
}

describe("home", () => {
  it("opens the full Markets tab from View all", () => {
    const { onTab } = renderHome();
    fireEvent.click(screen.getByRole("button", { name: "View all markets" }));
    expect(onTab).toHaveBeenCalledWith("markets");
  });

  it("shows the rewards as a carousel with a dot per card, and opens a reward's market", () => {
    const { onOpenMarket } = renderHome();
    const carousel = screen.getByRole("group", { name: "Rewards" });
    expect(carousel.getAttribute("aria-roledescription")).toBe("carousel");
    const dots = within(screen.getByRole("list", { name: "Choose a reward" })).getAllByRole("button");
    expect(dots).toHaveLength(4);
    expect(dots[0]?.getAttribute("aria-current")).toBe("true");
    fireEvent.click(within(carousel).getByRole("button", { name: /Trade DOT/ }));
    expect(onOpenMarket).toHaveBeenCalledWith("DOT-USD");
  });

  it("lists DOT, RAY and SKY as top gainers and RENDER, HIVE and PUMP as top losers", () => {
    const { gainers, losers } = gainersAndLosers([...markets.values()]);
    expect(gainers.map((m) => m.baseAsset)).toEqual(["DOT", "RAY", "SKY"]);
    expect(losers.map((m) => m.baseAsset)).toEqual(["RENDER", "HIVE", "PUMP"]);
  });
});
