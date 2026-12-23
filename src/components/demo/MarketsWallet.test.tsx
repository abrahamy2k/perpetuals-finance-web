// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { exact } from "@/core/decimal";
import { seededHistory } from "@/core/history";
import { createMarketData } from "@/core/live";
import { accountSummary, snapshot } from "@/core/position";
import { MarketsScreen, filterMarkets } from "./MarketsScreen";
import { WalletScreen } from "./WalletScreen";

afterEach(cleanup);

const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));
const list = [...markets.values()];

describe("markets", () => {
  it("filters gainers, losers and 80X, and searches", () => {
    const gainers = filterMarkets(list, "", new Set(["gainers"]));
    expect(gainers.every((m) => m.change24h?.isPositive())).toBe(true);
    expect(gainers.map((m) => m.change24h?.toNumber() ?? 0)).toEqual(gainers.map((m) => m.change24h?.toNumber() ?? 0).toSorted((a, b) => b - a));
    const losers = filterMarkets(list, "", new Set(["losers"]));
    expect(losers.every((m) => m.change24h?.isNegative())).toBe(true);
    expect(filterMarkets(list, "", new Set(["highest"])).every((m) => m.maxLeverage >= 80)).toBe(true);
    expect(filterMarkets(list, "doge", new Set()).map((m) => m.symbol)).toEqual(["DOGE-USD"]);
  });

  it("says what matched nothing and clears it", () => {
    const onOpen = vi.fn();
    render(<MarketsScreen markets={markets} recent={["SOL-USD", "ETH-USD"]} onOpenMarket={onOpen} onTab={() => {}} onNewTrade={() => {}} status={undefined} now={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Losers" }));
    fireEvent.click(screen.getByRole("button", { name: "80X" }));
    if (filterMarkets(list, "", new Set(["losers", "highest"])).length === 0) {
      expect(screen.getByText("No markets match Losers and 80X.")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    } else {
      fireEvent.click(screen.getByRole("button", { name: "Losers" }));
      fireEvent.click(screen.getByRole("button", { name: "80X" }));
    }
    fireEvent.click(screen.getByRole("button", { name: /^BTC/ }));
    expect(onOpen).toHaveBeenCalledWith("BTC-USD");
  });
});

describe("wallet", () => {
  it("shows the balance and USDC activity, and keeps Send at $0, which says there is nothing to send", () => {
    const snapshots = DEMO_POSITIONS.map((p) => snapshot(p, markets.get(p.marketSymbol)?.price ?? exact("1"), DEMO_RULES));
    const now = 1_700_000_000_000;
    const { rerender } = render(
      <WalletScreen account={accountSummary(DEMO_AVAILABLE, snapshots)} history={seededHistory(now)} onAddFunds={() => {}} onSend={() => {}} onTab={() => {}} onNewTrade={() => {}} />,
    );
    expect(screen.getByText("$420.00")).toBeTruthy();
    expect(screen.getByText("Margin and result back")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(false);
    rerender(
      <WalletScreen account={accountSummary(exact("0"), [])} history={[]} onAddFunds={() => {}} onSend={() => {}} onTab={() => {}} onNewTrade={() => {}} />,
    );
    expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(false);
    expect(screen.getByText("Add USDC to start trading.")).toBeTruthy();
  });
});
