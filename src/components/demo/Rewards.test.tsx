// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DemoRoot } from "./DemoRoot";

/** Rewards on the screens: the card, the Wallet and Positions rows, and what the market and the position list. */

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = (query: string) =>
    ({ matches: query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string | RegExp) => {
  const button = screen.getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
  wait(600);
};

function start(props: Partial<ComponentProps<typeof DemoRoot>> = {}) {
  vi.useFakeTimers();
  render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" {...props} />);
  wait(50);
}

/** New trade, the market, $70 at 5X. */
function ticket(symbol: string) {
  tap("Trade");
  const picker = screen.getByRole("dialog", { name: "New trade" });
  fireEvent.change(within(picker).getByRole("searchbox"), { target: { value: symbol } });
  tap(new RegExp(`^${symbol}`));
  for (const key of "70") tap(key);
  tap(/^Leverage \d+X, change/);
  tap("5X");
  fireEvent.click(within(screen.getByRole("dialog", { name: "Leverage" })).getByRole("button", { name: "Done" }));
  wait(600);
}

function open(symbol: string) {
  ticket(symbol);
  tap("Review");
  tap(/^Open long/);
  wait(1600);
}

const rows = (heading: string) => within(screen.getByRole("heading", { name: heading }).parentElement as HTMLElement).getAllByRole("listitem").map((row) => row.textContent);

describe("a reward pays when its trade opens", () => {
  it("credits $5 for XRP $70 at 5X: $1,884.96, Paid on Home, one row above the open", () => {
    start();
    expect(screen.getByRole("button", { name: "+5 USDC Trade XRP" })).toBeTruthy();
    open("XRP");
    expect(document.body.textContent).not.toContain("Reward");
    tap("Done");
    tap("Home");
    expect(screen.getByText("$1,884.96 available")).toBeTruthy();
    expect(screen.getByRole("button", { name: "+5 USDC Paid for trading XRP" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "+15 USDC Trade ETH" })).toBeTruthy();

    tap("Wallet");
    expect(screen.getAllByText("$1,884.96").length).toBeGreaterThan(0);
    expect(rows("USDC activity").slice(0, 2)).toEqual([
      "Reward+$5.00XRP-USD · Just nowTo available",
      "Opened XRP long−$70.18XRP-USD 5X · Just nowIncl. $0.18 fee",
    ]);
    const amount = screen.getByText("+$5.00");
    expect(amount.className).toContain("text-text-primary");

    tap("Positions");
    expect(rows("History").slice(0, 2)).toEqual(["Reward+$5.00XRP-USD · Just nowTo available", "Opened long$350.00XRP-USD 5X · Just nowMargin $70.00"]);
    expect(screen.getByText("+$5.00").className).toContain("text-text-primary");
  });

  it("lists the reward under its market and not under its position", () => {
    start();
    open("XRP");
    tap("View position");
    expect(rows("Recent activity").some((row) => row?.startsWith("Reward"))).toBe(false);
    tap("Back");
    tap("Home");
    tap("+5 USDC Paid for trading XRP");
    expect(rows("Recent activity")[0]).toBe("Reward+$5.00XRP-USD · Just nowTo available");
  });

  it("pays an unknown order only once it clears as filled", () => {
    start({ orderAnswer: "unknown", resolveAfterMs: 5_000 });
    ticket("XRP");
    tap("Review");
    tap(/^Open long/);
    wait(1_600);
    fireEvent.click(within(screen.getByRole("dialog", { name: /Review/ })).getByRole("button", { name: "Close" }));
    wait(600);
    tap("Back");
    expect(screen.getByRole("button", { name: "+5 USDC Trade XRP" })).toBeTruthy();
    expect(screen.getByText("$1,879.96 available")).toBeTruthy();
    wait(6_000);
    expect(screen.getByRole("button", { name: "+5 USDC Paid for trading XRP" })).toBeTruthy();
    expect(screen.getByText("$1,884.96 available")).toBeTruthy();
  });

  it("pays nothing for SOL", () => {
    start();
    open("SOL");
    tap("Done");
    tap("Home");
    expect(screen.getByText("$1,879.96 available")).toBeTruthy();
    expect(screen.queryByText("Paid")).toBeNull();
  });
});
