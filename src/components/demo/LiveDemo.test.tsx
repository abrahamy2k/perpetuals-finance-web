// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { START_TIMEOUT_MS } from "@/core/live";
import saved from "@/core/live/saved/snapshot-2026-12-22.json";
import { FakeTransport } from "@/core/live/testing";
import { DemoApp } from "./DemoApp";

/** The browser is never asked for the network: a request or a socket of its own fails the test. */
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 14, 29, 30) });
  vi.stubGlobal("fetch", () => {
    throw new Error("A test reached for the network");
  });
  vi.stubGlobal("WebSocket", function Refused() {
    throw new Error("A test reached for the network");
  });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
  window.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  vi.stubGlobal("IntersectionObserver", class {
    observe() {}
    disconnect() {}
  });
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const tap = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getAllByRole("button", { name })[0]!));
const page = () => document.body.textContent ?? "";
const frame = (coin: string, markPx: string, prevDayPx = "1") =>
  JSON.stringify({ channel: "activeAssetCtx", data: { coin, ctx: { markPx, prevDayPx, funding: "0.0000125", openInterest: "10", dayNtlVlm: "5" } } });
const SEEN = "perpetuals-demo-notice-live";

async function openLive(transport = new FakeTransport()) {
  transport.answers.push(saved.answer);
  render(<DemoApp glass="auto" transport={transport} />);
  await tap("Open the demo");
  await wait();
  act(() => transport.socket.handlers.onOpen());
  const price = (coin: string, mark: string, previous?: string) => act(() => transport.socket.handlers.onMessage(frame(coin, mark, previous)));
  price("SOL", "57.421", "57.635");
  await wait();
  return { transport, price };
}

describe("a visit on live prices", () => {
  it("contacts nobody before the tap, then waits without a figure", async () => {
    const transport = new FakeTransport();
    transport.answers.push(saved.answer);
    render(<DemoApp glass="auto" transport={transport} />);
    await wait(10_000);
    expect(transport.infoRequests).toHaveLength(0);
    await tap("Open the demo");
    await wait();
    expect(transport.infoRequests).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Getting live prices");
    expect(page()).not.toMatch(/\$\d/);
  });

  it("opens Home with the account placed around the prices, and its parts add up", async () => {
    await openLive();
    expect(page()).toContain("4.3% to liquidation");
    expect(page()).toContain("$1,950.14 available");
    expect(page()).not.toContain("Example prices");
    const equity = page().match(/Total equity \(USDC\)(\$[\d,.]+)/)?.[1];
    await tap("Wallet");
    const rows = [...document.querySelectorAll("dl div")].map((row) => row.textContent);
    expect(rows).toContain(`Total equity${equity}`);
    const amount = (term: string) => Number((rows.find((r) => r?.startsWith(term)) ?? "").slice(term.length).replace(/[$,+]/g, "").replace("−", "-"));
    expect(amount("Available") + amount("In positions") + amount("Unrealised PnL")).toBeCloseTo(amount("Total equity"), 6);
    expect(page()).toContain("−$70.16");
    expect(page()).toContain("+$134.82");
  });

  it("connects at once after a reload in the same visit", async () => {
    window.sessionStorage.setItem(SEEN, "1");
    const transport = new FakeTransport();
    transport.answers.push(saved.answer);
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    expect(transport.infoRequests).toHaveLength(1);
    expect(page()).toContain("Getting live prices");
  });

  it("does not take another notice, or one read before live prices existed, for this one", async () => {
    for (const key of ["perpetuals-demo-notice", "perpetuals-demo-notice-saved", "perpetuals-demo-notice-table"]) window.sessionStorage.setItem(key, "1");
    const transport = new FakeTransport();
    transport.answers.push(saved.answer);
    render(<DemoApp glass="auto" transport={transport} />);
    await wait(10_000);
    expect(transport.infoRequests).toHaveLength(0);
    expect(page()).toContain("Opening the demo connects your browser to Hyperliquid's public prices.");
  });

  it("opens where the browser blocks storage", async () => {
    const blocked = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await openLive();
    expect(page()).toContain("Total equity");
    blocked.mockRestore();
  });

  it("has the venue's limits: a 20X+ chip with four markets", async () => {
    await openLive();
    await tap("Markets");
    await tap("20X+");
    const list = screen.getAllByRole("listitem").map((li) => li.textContent).filter((t) => /\dX/.test(t ?? ""));
    expect(list.map((t) => t?.match(/^[A-Z]+?(?=\d)/)?.[0])).toEqual(["BTC", "ETH", "XRP", "SOL"]);
    expect(screen.queryByRole("button", { name: "80X" })).toBeNull();
  });

  it("leaves out Top gainers when nothing rose", async () => {
    const [meta, contexts] = saved.answer as [unknown, { markPx: string; prevDayPx: string }[]];
    const transport = new FakeTransport();
    transport.answers.push([meta, contexts.map((c) => ({ ...c, prevDayPx: String(Number(c.markPx) * 1.1) }))]);
    window.sessionStorage.setItem(SEEN, "1");
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    act(() => transport.socket.handlers.onOpen());
    act(() => transport.socket.handlers.onMessage(frame("SOL", "57.4", "60")));
    await wait();
    expect(screen.queryByText("Top gainers")).toBeNull();
    expect(screen.getByText("Top losers")).toBeTruthy();
  });
});

describe("when live prices do not answer", () => {
  it("offers the choice within 6 s, with no figure before it", async () => {
    const transport = new FakeTransport();
    transport.answers.push(new Promise(() => undefined));
    render(<DemoApp glass="auto" transport={transport} />);
    await tap("Open the demo");
    await wait(START_TIMEOUT_MS - 1);
    expect(screen.queryByRole("alert")).toBeNull();
    await wait(1);
    expect(screen.getByRole("alert").textContent).toBe(
      "Live prices did not answer.You can try again, or open the demo with example prices from 22 December 2026, moved by a script. Reload the page to come back to live prices.",
    );
    expect(page()).not.toMatch(/\$\d/);
    transport.answers.push(saved.answer);
    await tap("Try again");
    await wait();
    expect(transport.infoRequests).toHaveLength(2);
    expect(page()).toContain("Getting live prices");
  });

  it("shows example prices with no line about them, and a reload goes back to live ones", async () => {
    const transport = new FakeTransport();
    transport.answers.push(new Error("offline"));
    render(<DemoApp glass="auto" transport={transport} />);
    await tap("Open the demo");
    await wait();
    await tap("Open with example prices");
    await wait();
    for (const tab of ["Home", "Markets", "Positions", "Wallet"]) {
      await act(async () => void fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name: tab })));
      expect(page(), tab).toMatch(/\$\d/);
      expect(page(), tab).not.toMatch(/example prices|restart with/i);
    }
    await wait(120_000);
    expect(transport.infoRequests).toHaveLength(1);
    cleanup();
    transport.answers.push(saved.answer);
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    expect(page()).toContain("Getting live prices");
    act(() => transport.socket.handlers.onOpen());
    act(() => transport.socket.handlers.onMessage(frame("SOL", "57.4")));
    await wait();
    expect(page()).toContain("Total equity");
  });
});

describe("when live prices stop", () => {
  const openDoge = async () => {
    await tap("Positions");
    await tap(/DOGE-USD/);
  };

  it("pauses and never becomes example prices", async () => {
    const { transport } = await openLive();
    act(() => transport.socket.handlers.onClose());
    await wait(1_000);
    expect(page()).toContain("Prices are delayed. Reconnecting.");
    await openDoge();
    expect(page()).toContain("Prices delayed. Trading resumes when prices update.");
    await wait(60_000);
    expect(page()).not.toContain("Example prices");
  });

  it("says a position was liquidated while prices were delayed, at the time the candles show", async () => {
    const { transport, price } = await openLive();
    const now = Date.now();
    await openDoge();
    // The chart's two requests have no answer here.
    await wait(500);
    expect(page()).toContain("The chart did not load.");
    for (let s = 0; s < 90; s += 5) {
      price("SOL", "57.4", "57.6");
      await wait(5_000);
    }
    const crossed = Math.floor(now / 60_000) * 60_000 + 60_000;
    transport.answers.push([{ t: crossed, T: crossed + 59_999, s: "DOGE", i: "1m", o: "0.0470", c: "0.0471", h: "0.0471", l: "0.0440", v: "1", n: 1 }]);
    price("DOGE", "0.0471", "0.0478");
    await wait(1_000);
    expect(page()).toContain("DOGE long was liquidated at $0.045358 while prices were delayed. You lost the $200.00 margin on this position. Your other funds were not affected.");
    expect(page()).toContain("−$200.00");
    expect(page()).toContain("1 min ago");
    await tap("Back");
    expect(page()).toContain("2 open");
  });
});
