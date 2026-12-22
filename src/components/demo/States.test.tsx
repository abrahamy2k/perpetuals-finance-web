// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMarketData } from "@/core/live";
import { MarketsScreen } from "./MarketsScreen";
import { chartPaths } from "./PriceChart";
import { lastUpdatedText } from "./StaleNote";

afterEach(cleanup);
const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));

describe("stale and feed states", () => {
  it("says when prices last updated", () => {
    expect(lastUpdatedText(0, 12_000)).toBe("Last updated 12 s ago.");
    expect(lastUpdatedText(0, 6 * 60_000 + 5_000)).toBe("Last updated 6 min ago.");
  });

  it("offers Try again when the feed fails", () => {
    const onRetry = vi.fn();
    render(<MarketsScreen markets={markets} onOpenMarket={() => {}} onTab={() => {}} onNewTrade={() => {}} feedError stale={false} onRetry={onRetry} now={0} />);
    expect(screen.getByText("Prices are not updating. Check your connection.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("search (Markets)", () => {
  it("gives the screen to the results, counts them and cancels", () => {
    render(<MarketsScreen markets={markets} onOpenMarket={() => {}} onTab={() => {}} onNewTrade={() => {}} feedError={false} stale={false} onRetry={() => {}} now={0} />);
    const field = screen.getByRole("searchbox", { name: "Search markets" });
    fireEvent.focus(field);
    expect(screen.queryByRole("group", { name: "Filters" })).toBeNull();
    fireEvent.change(field, { target: { value: "do" } });
    // Dogecoin, Polkadot and Lido DAO.
    expect(screen.getByText("3 markets")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("group", { name: "Filters" })).toBeTruthy();
  });
});

describe("price chart", () => {
  it("draws the line and area inside the box and marks the last point", () => {
    const { line, area, last } = chartPaths([
      { t: 0, p: 10 },
      { t: 50, p: 12 },
      { t: 100, p: 11 },
    ]);
    expect(line.startsWith("M0.0,")).toBe(true);
    expect(area.endsWith("Z")).toBe(true);
    expect(last.x).toBe(370);
  });
});
