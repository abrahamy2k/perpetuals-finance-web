// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import saved from "@/core/live/saved/snapshot-2026-12-22.json";
import { FakeTransport } from "@/core/live/testing";
import { DemoApp } from "./DemoApp";

/** The window's width, as the page asks for it: 1100 px and wider is the framed column. */
let wide = false;
const watchers = new Set<() => void>();
/** What each title band was last watched against: the column, or the page (null). */
let roots: (Element | null)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 14, 29, 30) });
  wide = false;
  watchers.clear();
  roots = [];
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes("min-width: 1100px") && wide;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => watchers.add(listener),
    removeEventListener: (_: string, listener: () => void) => watchers.delete(listener),
  })) as never;
  window.scrollTo = () => {};
  HTMLElement.prototype.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(_: unknown, options?: { root?: Element | null }) {
        roots.push(options?.root ?? null);
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("fetch", () => {
    throw new Error("A test reached for the network");
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const tap = async (name: string | RegExp) => {
  const open = document.querySelector("dialog[open]");
  const button = (open ? within(open as HTMLElement) : screen).getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  await act(async () => void fireEvent.click(button));
  await wait(200);
};
const resize = (to: "wide" | "narrow") =>
  act(() => {
    wide = to === "wide";
    for (const watcher of [...watchers]) watcher();
  });
const frame = () => document.querySelector("[data-frame]");
const panel = () => screen.queryByRole("complementary", { name: "About this screen" });
const available = () => screen.getByRole("region", { name: "Available (USDC)" }).textContent;

async function addFundsAndOpenWallet() {
  await tap("Add funds");
  await tap("$500");
  await tap("Add $500");
  // In pieces, so React draws between the credit and the sheet leaving.
  for (let i = 0; i < 4; i += 1) await wait(500);
  await tap("Wallet");
}

describe("a window resized across 1100 px, or a tablet turned", () => {
  it("keeps the account and the screen, both ways", async () => {
    render(<DemoApp glass="auto" prices="table" feed="frozen" splash={false} />);
    await wait();
    await addFundsAndOpenWallet();
    expect(available()).toContain("$2,450.14");
    expect(frame()).toBeNull();
    expect(panel()).toBeNull();

    resize("wide");
    expect(frame()).not.toBeNull();
    expect(within(panel()!).getByRole("heading", { name: "Wallet" })).toBeTruthy();
    expect(available()).toContain("$2,450.14");
    expect(document.documentElement.dataset.framed).toBe("");

    resize("narrow");
    expect(frame()).toBeNull();
    expect(panel()).toBeNull();
    expect(available()).toContain("$2,450.14");
    expect(screen.getByRole("heading", { name: "Wallet", level: 1 })).toBeTruthy();
    expect(document.documentElement.dataset.framed).toBeUndefined();
  });

  it("keeps the same account when it starts wide", async () => {
    wide = true;
    render(<DemoApp glass="auto" prices="table" feed="frozen" splash={false} />);
    await wait();
    await addFundsAndOpenWallet();
    resize("narrow");
    resize("wide");
    expect(available()).toContain("$2,450.14");
    expect(frame()).not.toBeNull();
  });

  it("watches the title against the new scroll host", async () => {
    render(<DemoApp glass="auto" prices="table" feed="frozen" splash={false} />);
    await wait();
    await tap("Wallet");
    expect(roots.at(-1)).toBeNull();
    resize("wide");
    expect(roots.at(-1)).toBe(frame());
    resize("narrow");
    expect(roots.at(-1)).toBeNull();
  });

  it("carries the place the person was reading to the new scroll host", async () => {
    const column = vi.spyOn(HTMLElement.prototype, "scrollTo").mockImplementation(() => {});
    const page = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    render(<DemoApp glass="auto" prices="table" feed="frozen" splash={false} />);
    await wait();
    await tap("Markets");
    vi.spyOn(window, "scrollY", "get").mockReturnValue(240);
    fireEvent.scroll(window);
    column.mockClear();
    resize("wide");
    expect(column).toHaveBeenCalledWith({ top: 240 });
    vi.spyOn(frame() as HTMLElement, "scrollTop", "get").mockReturnValue(96);
    fireEvent.scroll(frame() as HTMLElement);
    page.mockClear();
    resize("narrow");
    expect(page).toHaveBeenCalledWith({ top: 96 });
  });

  it("keeps the one connection of a live visit, and the positions where they were placed", async () => {
    const transport = new FakeTransport();
    transport.answers.push(saved.answer);
    const price = (coin: string, markPx: string) =>
      act(() => transport.socket.handlers.onMessage(JSON.stringify({ channel: "activeAssetCtx", data: { coin, ctx: { markPx, prevDayPx: "57.6" } } })));
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    // The window is resized while the splash is still up: nothing starts again.
    resize("wide");
    resize("narrow");
    act(() => transport.socket.handlers.onOpen());
    price("SOL", "57.421");
    resize("wide");
    expect(document.querySelector("[data-frame] [data-splash]")).not.toBeNull();
    resize("narrow");
    await wait(1150);
    await wait(320);
    await wait(500);
    // The price moves away from where the visit started: an account placed again would move with it.
    price("SOL", "60");
    await wait(600);
    await addFundsAndOpenWallet();
    const balance = () => screen.getByRole("heading", { name: "Balance" }).parentElement?.textContent;
    const before = balance();
    expect(before).toContain("$2,450.14");

    resize("wide");
    resize("narrow");
    resize("wide");
    await wait(600);
    expect(transport.sockets).toHaveLength(1);
    expect(transport.socket.closed).toBe(false);
    expect(transport.infoRequests).toHaveLength(1);
    expect(balance()).toBe(before);
  });
});
