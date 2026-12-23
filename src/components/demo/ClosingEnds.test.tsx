// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoRoot } from "./DemoRoot";
import { CLOSED_MS } from "./motion";

let reduce = false;
beforeEach(() => {
  reduce = false;
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = (query: string) => ({ matches: reduce && query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string | RegExp) => {
  const open = document.querySelector<HTMLElement>("dialog[open]");
  const button = (open ? within(open) : screen).getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
};
function start(props: Partial<ComponentProps<typeof DemoRoot>> = {}) {
  render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" {...props} />);
  wait(50);
}
const main = () => document.querySelector<HTMLElement>("#main");
const list = () => [...document.querySelectorAll<HTMLElement>('li[data-form="card"], li[data-form="row"]')];
const symbols = () => list().map((row) => /^[A-Z]+/.exec(row.textContent)?.[0]);
const row = (symbol: string) => list().find((item) => item.textContent.startsWith(symbol));
const history = () => [...(screen.getByRole("heading", { name: "History" }).parentElement?.querySelectorAll<HTMLElement>("li") ?? [])];
/** From the open detail: closes `share` of it. The sheet's answer takes about a second. */
function close(share = "100%") {
  tap("Close");
  wait(400);
  tap(share);
  tap(`Close ${share}`);
  for (let i = 0; i < 200 && document.querySelector("dialog[open]:not([data-leaving])"); i += 1) wait(10);
}
function closeFromPositions(symbol: string, share?: string) {
  if (!screen.queryByRole("heading", { level: 1, name: "Positions" })) tap("Positions");
  wait(100);
  tap(new RegExp(`^${symbol}-USD`));
  wait(100);
  close(share);
}

describe("on the detail", () => {
  it("fades the last reading, then says it is closed, with Done there from the first frame", () => {
    start();
    closeFromPositions("DOGE");
    expect(main()?.hasAttribute("data-ending")).toBe(true);
    expect(main()?.hasAttribute("inert")).toBe(true);
    expect(main()?.textContent).toContain("4.3%");
    expect(screen.queryByRole("heading", { name: "Long DOGE closed" })).toBeNull();
    expect(document.querySelector("footer")?.textContent).toBe("Done");
    wait(CLOSED_MS.summary);
    expect(screen.getByRole("heading", { name: "Long DOGE closed" })).toBeTruthy();
    expect(main()?.className).toContain("demo-row-in");
    expect(main()?.textContent).not.toContain("4.3%");
  });

  it("shows what a part closed changed, once, and leaves the distance alone", () => {
    start();
    closeFromPositions("SOL", "50%");
    const fresh = () => [...document.querySelectorAll(".demo-resized")].map((item) => item.textContent);
    expect(main()?.hasAttribute("data-ending")).toBe(false);
    expect(fresh()).toEqual(["+$4.42+12.64%", "$175.00", "$35.00"]);
    expect(document.querySelector("[aria-label='Distance to liquidation'] .demo-resized")).toBeNull();
    // Opened again, its figures are simply there.
    wait(400);
    tap("Back");
    tap(/^SOL-USD/);
    expect(fresh()).toEqual([]);
  });

  it("gives no such end to a position the system closes", () => {
    start({ move: { symbol: "DOGE-USD", price: "0.2100", afterMs: 3000 } });
    tap("Positions");
    tap(/^DOGE-USD/);
    wait(4000);
    expect(main()?.textContent).toContain("DOGE long liquidated");
    expect(document.querySelector("[data-ending], main.demo-row-in")).toBeNull();
    tap("Done");
    expect(symbols()).toEqual(["ETH", "SOL"]);
    expect(history()[0]?.textContent).toMatch(/^Liquidated/);
    expect(document.querySelector("[data-arriving]")).toBeNull();
  });

  it("is over at once with Reduce Motion, on both screens", () => {
    reduce = true;
    start();
    closeFromPositions("DOGE");
    expect(screen.getByRole("heading", { name: "Long DOGE closed" })).toBeTruthy();
    wait(400);
    tap("Done");
    expect(symbols()).toEqual(["ETH", "SOL"]);
    expect(history()[0]?.textContent).toMatch(/^Closed long/);
  });
});

/** The summary's Done, once the sheet that closed it has gone. */
const done = () => {
  wait(CLOSED_MS.summary);
  tap("Done");
};

describe("on Positions, after Done", () => {
  it("keeps the row in its place while the screen comes in, fades it, then lets its result into History", () => {
    start();
    closeFromPositions("DOGE");
    // As soon as the sheet has left, while the reading is still fading.
    wait(230);
    expect(main()?.hasAttribute("data-ending")).toBe(true);
    tap("Done");
    expect(symbols()).toEqual(["DOGE", "ETH", "SOL"]);
    expect(screen.getByText(/^2 open/)).toBeTruthy();
    expect(row("DOGE")?.hasAttribute("inert")).toBe(true);
    expect(history()[0]?.textContent).toMatch(/^Funding/);
    wait(CLOSED_MS.seen);
    expect(row("DOGE")?.hasAttribute("data-leaving")).toBe(true);
    expect(document.querySelector("[data-form='ground']")?.hasAttribute("data-leaving")).toBe(false);
    wait(CLOSED_MS.row);
    expect(symbols()).toEqual(["ETH", "SOL"]);
    expect(history()[0]?.textContent).toMatch(/^Closed long/);
    expect(history()[0]?.hasAttribute("data-arriving")).toBe(true);
  });

  it("waits while a finger is on the list, plays once, and lets another row be opened in the middle", () => {
    start();
    closeFromPositions("DOGE");
    done();
    const eth = screen.getByRole("button", { name: /^ETH-USD/ });
    fireEvent.touchStart(eth);
    wait(3000);
    expect(symbols()).toEqual(["DOGE", "ETH", "SOL"]);
    fireEvent.touchEnd(eth);
    fireEvent.click(eth);
    expect(document.querySelector("header")?.textContent).toBe("ETHShort 10X");
    tap("Back");
    expect(symbols()).toEqual(["ETH", "SOL"]);
    expect(history()[0]?.textContent).toMatch(/^Closed long/);
    expect(document.querySelector("[data-arriving]")).toBeNull();
  });

  it("ends the last position too, with the empty message in the place of the summary from the first frame", () => {
    start();
    for (const symbol of ["DOGE", "ETH"]) {
      closeFromPositions(symbol);
      done();
      wait(1000);
    }
    closeFromPositions("SOL");
    done();
    expect(screen.getByText("No open positions. Pick a market to open one.")).toBeTruthy();
    expect(screen.queryByText(/ open · /)).toBeNull();
    expect(symbols()).toEqual(["SOL"]);
    wait(CLOSED_MS.seen);
    // Its ground holds no other row: it goes with it.
    expect(document.querySelector("[data-form='ground']")?.hasAttribute("data-leaving")).toBe(true);
    wait(CLOSED_MS.row);
    expect(screen.queryByRole("region", { name: "Open positions" })).toBeNull();
    expect(history()[0]?.textContent).toMatch(/^Closed long/);
  });

  it("goes back to Home when it was opened from there, and says nothing about it later", () => {
    start();
    tap("View DOGE");
    close();
    expect(main()?.hasAttribute("data-ending")).toBe(true);
    done();
    expect(screen.getByRole("heading", { name: "Home" })).toBeTruthy();
    tap("Positions");
    expect(symbols()).toEqual(["ETH", "SOL"]);
    expect(document.querySelector("[data-arriving]")).toBeNull();
  });
});

describe("the times", () => {
  it("are the same in the CSS", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const { sheet, line, out, summary, row: fade } = CLOSED_MS;
    expect(css).toContain(`animation: demo-fade-out ${line}ms ease-out ${sheet}ms both`);
    expect(css).toContain(`animation: demo-fade-out ${out}ms ease-out ${sheet + line}ms both`);
    expect(css).toContain(`animation: demo-fade-out ${fade}ms ease-out both`);
    expect(sheet + line + out).toBe(summary);
  });
});
