// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { createMarketData } from "@/core/live";
import { accountSummary, snapshot } from "@/core/position";
import { rewardCards } from "@/core/rewards";
import { HomeScreen } from "./HomeScreen";
import { MarketsScreen } from "./MarketsScreen";
import { PositionsScreen } from "./PositionsScreen";
import { WalletScreen } from "./WalletScreen";

/** The titles of the tabs' own screens. */

const markets = new Map(createMarketData({ source: "demo", seed: 7n }).markets().map((m) => [m.symbol, m]));
const snapshots = DEMO_POSITIONS.map((p) => snapshot(p, markets.get(p.marketSymbol)!.price, DEMO_RULES));
const account = accountSummary(DEMO_AVAILABLE, snapshots);
const noop = () => {};

const positions = (open = snapshots, stale = false) => (
  <PositionsScreen
    snapshots={open}
    account={account}
    orders={[]}
    history={[]}
    now={0}
    onOpenPosition={noop}
    onCancelOrder={noop}
    onTab={noop}
    onNewTrade={noop}
    status={stale ? { kind: "stale" } : undefined}
  />
);
const marketList = (over: { stale?: boolean; feedError?: boolean } = {}) => (
  <MarketsScreen markets={markets} recent={[]} onOpenMarket={noop} onTab={noop} onNewTrade={noop} status={over.feedError ? { kind: "error", onRetry: noop } : over.stale ? { kind: "stale" } : undefined} now={0} />
);
const wallet = <WalletScreen account={account} history={[]} onAddFunds={noop} onSend={noop} onTab={noop} onNewTrade={noop} />;

let leave: (visible: boolean) => void = noop;
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        leave = (visible) => act(() => report([{ isIntersecting: visible }]));
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const band = () => document.querySelector<HTMLElement>("[data-title-band]");
/** `a` comes before `b` on the page. */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the title of a tab's screen", () => {
  it.each([
    ["Markets", marketList()],
    ["Positions", positions()],
    ["Wallet", wallet],
  ])("%s is the one first level heading, and the small one in the band is not read", (name, view) => {
    render(view);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([name]);
    expect(band()?.textContent).toBe(name);
    expect(band()?.getAttribute("aria-hidden")).toBe("true");
    expect(band()?.dataset.titleBand).toBe("hidden");
    leave(false);
    expect(band()?.dataset.titleBand).toBe("shown");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    leave(true);
    expect(band()?.dataset.titleBand).toBe("hidden");
  });

  it("a search takes its place, and the band stays quiet with it", () => {
    render(marketList());
    act(() => screen.getByPlaceholderText("Search").focus());
    expect(screen.getByRole("heading", { level: 1, name: "Markets" }).className).toBe("sr-only");
    leave(false);
    expect(band()?.dataset.titleBand).toBe("hidden");
  });

  it("Positions says what it holds once, under its title", () => {
    render(positions());
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.nextElementSibling?.textContent).toBe("3 open · Unrealised −$78.39, before fees");
    expect(screen.queryByRole("heading", { name: "Open positions" })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Open positions" })).getAllByRole("button")).toHaveLength(3);
  });

  it("with nothing open, the empty line follows the title and there is no summary", () => {
    render(positions([]));
    expect(screen.getByRole("heading", { level: 1 }).nextElementSibling?.textContent).toBe("No open positions. Pick a market to open one.");
    expect(screen.getByRole("button", { name: "Browse markets" })).toBeTruthy();
    expect(screen.queryByText(/Unrealised/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Open positions" })).toBeNull();
  });
});

describe("one action, one icon", () => {
  const icon = (button: HTMLElement) => button.querySelector<HTMLElement>("[style]")?.style.maskImage;

  it("the dock's Trade button has the name and the icon of Home's Trade, and the plus means Add funds", () => {
    render(<HomeScreen markets={markets} account={account} rewards={rewardCards({})} onAction={noop} onTab={noop} onOpenMarket={noop} />);
    const [action, dock] = screen.getAllByRole("button", { name: "Trade" });
    expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("button", { name: "Trade" })).toBe(dock);
    expect(icon(action!)).toContain("trade.svg");
    expect(icon(dock!)).toBe(icon(action!));
    const plus = screen.getAllByRole("button").filter((b) => icon(b)?.includes("plus.svg"));
    expect(plus.map((b) => b.textContent)).toEqual(["Add funds"]);
  });
});

describe("a banner comes under the title block", () => {
  it.each([
    ["Positions, delayed", positions(snapshots, true), /Prices are delayed/],
    ["Markets, delayed", marketList({ stale: true }), /Prices are delayed/],
    ["Markets, feed error", marketList({ feedError: true }), /Prices are not updating/],
  ])("%s", (_, view, text) => {
    render(view);
    expect(before(screen.getByRole("heading", { level: 1 }), screen.getByText(text))).toBe(true);
  });

  it.each([
    ["delayed", { kind: "stale" as const }, /Prices are delayed/],
    ["feed error", { kind: "error" as const, onRetry: noop }, /Prices are not updating/],
  ])("Home, %s: under total equity, its title", (_, status, text) => {
    render(<HomeScreen markets={markets} account={account} rewards={rewardCards({})} onAction={noop} onTab={noop} onOpenMarket={noop} status={status} />);
    const banner = screen.getByText(text);
    expect(before(screen.getByText("$1,950.14 available"), banner)).toBe(true);
    expect(before(banner, screen.getByRole("list", { name: "Actions" }))).toBe(true);
    expect(band()).toBeNull();
  });
});
