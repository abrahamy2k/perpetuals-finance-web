// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { START_TIMEOUT_MS } from "@/core/live";
import saved from "@/core/live/saved/snapshot-2026-12-22.json";
import { FakeTransport } from "@/core/live/testing";
import { DemoApp } from "./DemoApp";
import { SPLASH_MS } from "./motion";

let reduceMotion = false;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 18, 0, 0) });
  reduceMotion = false;
  vi.stubGlobal("fetch", () => {
    throw new Error("A test reached for the network");
  });
  vi.stubGlobal("WebSocket", function Refused() {
    throw new Error("A test reached for the network");
  });
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes("reduced-motion") && reduceMotion;
    },
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as never;
  window.scrollTo = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const page = () => document.body.textContent ?? "";
const splash = () => document.querySelector<HTMLElement>("[data-splash]");
const home = () => screen.queryByRole("heading", { name: "Home", level: 1 });
const frame = (coin: string, markPx: string) =>
  JSON.stringify({ channel: "activeAssetCtx", data: { coin, ctx: { markPx, prevDayPx: "1", funding: "0.0000125", openInterest: "10", dayNtlVlm: "5" } } });

/** A visit whose prices answer `after` ms from the start. */
async function visit(after: number, props: Partial<Parameters<typeof DemoApp>[0]> = {}) {
  const transport = new FakeTransport();
  transport.answers.push(saved.answer);
  render(<DemoApp glass="auto" transport={transport} {...props} />);
  await wait();
  await wait(after);
  act(() => transport.socket.handlers.onOpen());
  const price = (coin: string, mark: string) => act(() => transport.socket.handlers.onMessage(frame(coin, mark)));
  price("SOL", "57.421");
  return { transport, price };
}

describe("the splash", () => {
  it("is the whole first screen: the image, and one line that is heard but not yet seen", async () => {
    const transport = new FakeTransport();
    transport.answers.push(new Promise(() => undefined));
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    expect(splash()?.dataset.splash).toBe("on");
    expect(splash()?.querySelector("img")?.getAttribute("alt")).toBe("");
    const line = screen.getByRole("status");
    expect(line.textContent).toBe("Getting live prices");
    expect(line.dataset.slow).toBeUndefined();
    expect(home()).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the line only when prices take more than 2 s", async () => {
    const transport = new FakeTransport();
    transport.answers.push(new Promise(() => undefined));
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    await wait(SPLASH_MS.slowLine - 1);
    expect(screen.getByRole("status").dataset.slow).toBeUndefined();
    await wait(1);
    expect(screen.getByRole("status").dataset.slow).toBe("");
  });

  it("stays at least 900 ms, however fast prices are", async () => {
    await visit(100);
    await wait(SPLASH_MS.floor - 101);
    expect(splash()?.dataset.splash).toBe("on");
    expect(home()).toBeNull();
    expect(page()).not.toMatch(/\$\d/);
    await wait(1);
    expect(home()).not.toBeNull();
    expect(splash()?.dataset.splash).toBe("leaving");
  });

  it("hands over as soon as prices are in, once it has been seen", async () => {
    await visit(1500);
    await wait();
    expect(home()).not.toBeNull();
    expect(splash()?.dataset.splash).toBe("leaving");
    // It never took 2 s, so the line was never seen.
    expect(splash()?.querySelector<HTMLElement>("[role=status]")?.dataset.slow).toBeUndefined();
  });

  it("cross-fades: Home arrives whole under the leaving splash, which is gone 280 ms later", async () => {
    await visit(1000);
    await wait();
    const cover = splash()!;
    expect(cover.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector("[data-arriving]")).not.toBeNull();
    expect(page()).toContain("Total equity");
    expect(page()).toContain("4.3% to liquidation");
    await wait(SPLASH_MS.handOver - 1);
    expect(splash()).not.toBeNull();
    await wait(1);
    expect(splash()).toBeNull();
    expect(document.querySelector("[data-arriving]")).toBeNull();
  });

  it("places the positions around the price of the moment Home appears, so no figure is replaced", async () => {
    const { price } = await visit(100);
    // The price moves while the splash is still being seen.
    price("DOGE", "0.052");
    await wait(SPLASH_MS.floor);
    expect(page()).toContain("DOGE 4.3% to liquidation");
    const equity = () => page().match(/Total equity \(USDC\)(\$[\d,.]+)/)?.[1];
    const first = equity();
    await wait(SPLASH_MS.handOver + 400);
    expect(equity()).toBe(first);
  });

  it("gives the keyboard and the screen reader Home's heading when it is gone", async () => {
    await visit(1000);
    await wait();
    expect(document.activeElement).toBe(document.body);
    await wait(SPLASH_MS.handOver);
    expect(document.activeElement).toBe(home());
    expect(home()?.tabIndex).toBe(-1);
  });

  it("with reduced motion, cuts with no fade to wait for", async () => {
    reduceMotion = true;
    await visit(1000);
    await wait();
    await wait();
    expect(splash()).toBeNull();
    expect(document.activeElement).toBe(home());
  });

  it("also with the setting passed by the page that embeds it", async () => {
    await visit(1000, { motion: "reduce" });
    await wait();
    await wait();
    expect(splash()).toBeNull();
  });
});

describe("the splash when prices do not answer", () => {
  it("offers the choice under the mark at 6 s, and tries again on the same splash", async () => {
    const transport = new FakeTransport();
    transport.answers.push(new Promise(() => undefined));
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    await wait(START_TIMEOUT_MS);
    const cover = splash()!;
    expect(cover.dataset.splash).toBe("on");
    expect(screen.getByRole("alert").textContent).toContain("Live prices did not answer.");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Try again", "Open with example prices"]);
    transport.answers.push(saved.answer);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    await wait();
    expect(splash()).toBe(cover);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").dataset.slow).toBeUndefined();
    expect(transport.infoRequests).toHaveLength(2);
    act(() => transport.socket.handlers.onOpen());
    act(() => transport.socket.handlers.onMessage(frame("SOL", "57.4")));
    // It has been seen for 6 s already: the hand over does not wait again.
    await wait();
    expect(home()).not.toBeNull();
  });

  it("hands over to example prices the same way", async () => {
    const transport = new FakeTransport();
    transport.answers.push(new Error("offline"));
    render(<DemoApp glass="auto" transport={transport} />);
    await wait();
    await wait(SPLASH_MS.floor);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Open with example prices" })));
    expect(splash()?.dataset.splash).toBe("leaving");
    expect(home()).not.toBeNull();
    await wait(SPLASH_MS.handOver);
    expect(splash()).toBeNull();
    expect(document.activeElement).toBe(home());
  });
});

describe("the splash on scripted prices", () => {
  it("shows the mark, then Home, and asks nobody", async () => {
    const transport = new FakeTransport();
    render(<DemoApp glass="auto" prices="saved" transport={transport} />);
    await wait();
    expect(splash()?.dataset.splash).toBe("on");
    await wait(SPLASH_MS.floor - 1);
    expect(home()).toBeNull();
    await wait(1);
    expect(home()).not.toBeNull();
    await wait(SPLASH_MS.handOver);
    expect(splash()).toBeNull();
    await wait(60_000);
    expect(transport.infoRequests).toHaveLength(0);
    expect(transport.sockets).toHaveLength(0);
  });

  it("is skipped by a link that names a state: Home at once, and the focus where it was", async () => {
    render(<DemoApp glass="auto" prices="table" feed="frozen" splash={false} />);
    await wait();
    expect(splash()).toBeNull();
    expect(home()).not.toBeNull();
    expect(document.querySelector("[data-arriving]")).toBeNull();
    await wait(2_000);
    expect(document.activeElement).toBe(document.body);
  });
});

describe("a tab opened in the background", () => {
  it("asks nobody until it is looked at, and the splash is seen in full from then", async () => {
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const transport = new FakeTransport();
    transport.answers.push(saved.answer);
    render(<DemoApp glass="auto" transport={transport} />);
    await wait(30_000);
    expect(transport.infoRequests).toHaveLength(0);
    expect(splash()?.dataset.splash).toBe("on");
    hidden.mockReturnValue("visible");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await wait();
    expect(transport.infoRequests).toHaveLength(1);
    act(() => transport.socket.handlers.onOpen());
    act(() => transport.socket.handlers.onMessage(frame("SOL", "57.4")));
    await wait(SPLASH_MS.floor - 1);
    expect(home()).toBeNull();
    await wait(1);
    expect(home()).not.toBeNull();
    // Looking away again does not start anything over.
    hidden.mockReturnValue("hidden");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await wait(5_000);
    expect(transport.infoRequests).toHaveLength(1);
    expect(transport.sockets).toHaveLength(1);
    hidden.mockRestore();
  });
});

describe("leaving in the middle of the splash", () => {
  it("stops asking: no socket left open, no request after", async () => {
    const { transport } = await visit(100);
    cleanup();
    expect(transport.socket.closed).toBe(true);
    await wait(120_000);
    expect(transport.infoRequests).toHaveLength(1);
  });
});
