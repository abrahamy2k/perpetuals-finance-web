// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
    render(<MarketsScreen markets={markets} recent={["SOL-USD", "ETH-USD"]} onOpenMarket={() => {}} onTab={() => {}} onNewTrade={() => {}} feedError stale={false} onRetry={onRetry} now={0} />);
    const text = screen.getByText("Prices are not updating. Check your connection.");
    expect(text.className).toContain("text-text-primary");
    expect(text.querySelector<HTMLElement>("[aria-hidden]")?.style.maskImage).toContain("wifi-off");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("search (Markets)", () => {
  it("gives the screen to the results, counts them and cancels", () => {
    render(<MarketsScreen markets={markets} recent={["SOL-USD", "ETH-USD"]} onOpenMarket={() => {}} onTab={() => {}} onNewTrade={() => {}} feedError={false} stale={false} onRetry={() => {}} now={0} />);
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

describe("search before and after typing", () => {
  function search() {
    const onOpenMarket = vi.fn();
    render(<MarketsScreen markets={markets} recent={["SOL-USD", "ETH-USD"]} onOpenMarket={onOpenMarket} onTab={() => {}} onNewTrade={() => {}} feedError={false} stale={false} onRetry={() => {}} now={0} />);
    const field = screen.getByRole("searchbox", { name: "Search markets" });
    const type = (value: string) => fireEvent.change(field, { target: { value } });
    return { onOpenMarket, field, type };
  }
  const headings = () => screen.queryAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
  const tickers = (name: string) => within(screen.getByRole("region", { name })).getAllByRole("button").map((row) => /^[A-Z]+?(?=\d+X)/.exec(row.textContent ?? "")?.[0]);
  const rows = () => screen.getAllByRole("button", { name: /^[A-Z]+\d+X/ }).length;

  it("keeps the whole list until the field is focused, then shows Recent and Top movers", () => {
    const { field, onOpenMarket } = search();
    expect(headings()).toEqual([]);
    expect(screen.getByRole("button", { name: /^SUSHI/ })).toBeTruthy();
    fireEvent.focus(field);
    expect(headings()).toEqual(["Recent", "Top movers"]);
    expect(tickers("Recent")).toEqual(["SOL", "ETH"]);
    expect(tickers("Top movers")).toEqual(["SUI", "RENDER", "LDO", "AVAX"]);
    expect(screen.queryByRole("button", { name: /^SUSHI/ })).toBeNull();
    fireEvent.click(within(screen.getByRole("region", { name: "Top movers" })).getByRole("button", { name: /^LDO/ }));
    expect(onOpenMarket).toHaveBeenCalledWith("LDO-USD");
  });

  it("gives way to the results while typing, and comes back when the field is cleared", () => {
    const { field, type } = search();
    fireEvent.focus(field);
    type("so");
    expect(headings()).toEqual([]);
    expect(rows()).toBe(1);
    expect(screen.getByText("1 market")).toBeTruthy();
    type("  ");
    expect(headings()).toEqual(["Recent", "Top movers"]);
    type("");
    expect(headings()).toEqual(["Recent", "Top movers"]);
  });

  it("says when nothing matches, and Cancel returns the whole list", () => {
    const { field, type } = search();
    fireEvent.focus(field);
    type("zzz");
    expect(screen.getByText("No markets match “zzz”.")).toBeTruthy();
    expect(headings()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(headings()).toEqual(["Recent", "Top movers"]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(headings()).toEqual([]);
    expect(rows()).toBe(22);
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
