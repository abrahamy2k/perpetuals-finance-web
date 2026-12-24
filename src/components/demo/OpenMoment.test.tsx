// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoRoot } from "./DemoRoot";

let reduce = false;
beforeEach(() => {
  reduce = false;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = (query: string) =>
    ({ matches: reduce && query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "startViewTransition");
  Reflect.deleteProperty(Element.prototype, "getAnimations");
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string | RegExp) => {
  const button = screen.getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
};

/** From Home to the frame the answer to a $70 order comes. */
function order(props: Partial<ComponentProps<typeof DemoRoot>> = {}, limit = false) {
  vi.useFakeTimers();
  render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" {...props} />);
  wait(50);
  tap("Trade");
  fireEvent.change(within(screen.getByRole("dialog", { name: "New trade" })).getByRole("searchbox"), { target: { value: "SOL" } });
  tap(/^SOL/);
  wait(600);
  if (limit) {
    tap("Limit");
    for (const key of "180") tap(key);
    tap("Margin $0, type with the keypad");
  }
  tap("7");
  tap("0");
  tap("Review");
  wait(600);
  tap(limit ? /^Place limit long/ : /^Open long/);
  wait(1200);
}
const heading = (name: string) => screen.queryByRole("heading", { level: 1, name });
const arrivals = () => [...document.querySelectorAll(".demo-row-arrive")];

/** A browser with view transitions: the change is made in its callback. */
function withTransitions() {
  const seen: (string | undefined)[] = [];
  let finish = () => {};
  Object.assign(document, {
    startViewTransition: (change: () => void) => {
      seen.push(document.documentElement.dataset.travel);
      change();
      return { ready: Promise.resolve(), finished: new Promise<void>((resolve) => (finish = resolve)) };
    },
  });
  return { seen, finish: () => finish() };
}

describe("the result of a position that opened", () => {
  it("draws the meter once over its real reading, says it in one phrase, and has no check and no liquidation row", () => {
    order();
    const result = document.querySelector<HTMLElement>("[data-opened]");
    expect(result?.dataset.opened).toBe("safe");
    const words = within(result as HTMLElement);
    expect(words.getByText("19.5% to liquidation. Liquidation price $150.55. No warning.")).toBeTruthy();
    expect(words.getByText("19.5%").closest(".demo-open-land")).toBeTruthy();
    expect(words.getByText("at $150.55")).toBeTruthy();
    expect(words.queryByText("Liquidation price")).toBeNull();
    expect(result?.querySelector(".demo-icon")).toBeNull();
    expect(result?.querySelector(".demo-meter-born")).toBeTruthy();
    expect(words.getAllByRole("term").map((term) => term.textContent)).toEqual(["Size", "Margin", "Entry price", "Fee"]);
  });

  it("keeps the sheet under it, out of reach, only until it is covered, and never starts the draw again", () => {
    order();
    const drawn = document.querySelector(".demo-meter-born");
    expect(document.querySelector("dialog[open] [inert]")?.textContent).toContain("Review");
    expect(screen.queryByRole("button", { name: /^Opening long/ })).toBeNull();
    wait(160);
    expect(document.querySelector("dialog[open] [inert]")).toBeNull();
    expect(document.querySelector(".demo-meter-born")).toBe(drawn);
  });

  it("is final from the first frame with Reduce Motion", () => {
    reduce = true;
    order();
    expect(document.querySelector("[data-opened]")).toBeTruthy();
    expect(document.querySelector(".demo-meter-born, [data-opened] .demo-open-land, [data-opened] .demo-open-follow")).toBeNull();
  });

  it("gives an order found after a delay the same moment under its own title", () => {
    order({ orderAnswer: "unknown", resolveAfterMs: 4000 });
    wait(5000);
    expect(screen.getByText("Long SOL opened after a delay")).toBeTruthy();
    expect(document.querySelector("[data-opened] .demo-meter-born")).toBeTruthy();
    tap("Done");
    expect(heading("Positions")).toBeTruthy();
    expect(arrivals()).toHaveLength(1);
  });
});

describe("leaving the result", () => {
  it("Done goes to Positions, where only the new row arrives, once", () => {
    order();
    tap("Done");
    expect(heading("Positions")).toBeTruthy();
    expect(arrivals()).toHaveLength(1);
    expect(arrivals()[0]?.textContent).toMatch(/^SOL-USD.*Just now/);
    expect((arrivals()[0] as HTMLElement).dataset.form).toBe("row");
    wait(600);
    tap("Home");
    tap("Positions");
    expect(arrivals()).toHaveLength(0);
  });

  it("scrolls to the new row when it is below the fold", () => {
    const scrolls = vi.fn();
    window.scrollTo = scrolls as unknown as typeof window.scrollTo;
    const box = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(this: Element) {
      const low = this.classList.contains("demo-row-arrive");
      return { top: low ? 900 : 0, bottom: low ? 964 : 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
    });
    order();
    tap("Done");
    // Its bottom edge comes to rest on top of the dock and its fade, 136 px.
    expect(scrolls).toHaveBeenLastCalledWith({ top: 964 - (window.innerHeight - 136) });
    box.mockRestore();
  });

  it("a placed limit keeps its own screen, and goes to its row in Positions", () => {
    const { seen } = withTransitions();
    order({}, true);
    expect(screen.getByText("SOL limit long placed")).toBeTruthy();
    expect(document.querySelector("[data-opened], .demo-meter-born")).toBeNull();
    expect(screen.queryByRole("button", { name: "View order" })).toBeNull();
    const shown = vi.fn();
    Element.prototype.scrollIntoView = shown;
    tap("Done");
    expect(heading("Positions")).toBeTruthy();
    expect(shown.mock.contexts).toEqual([document.getElementById("orders")]);
    expect(seen).toEqual([]);
  });

  it("ends the draw where it is final before it leaves, and marks the page only while it travels", async () => {
    const { seen, finish } = withTransitions();
    const end = vi.fn();
    Object.assign(Element.prototype, { getAnimations: () => [{ finish: end }] });
    order();
    tap("View position");
    expect(end).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["view"]);
    expect(screen.getByRole("region", { name: "Distance to liquidation" }).querySelector("[data-distance-reading]")).toBeTruthy();
    expect(document.documentElement.dataset.travel).toBe("view");
    finish();
    await act(async () => {});
    expect(document.documentElement.dataset.travel).toBeUndefined();
  });

  it("changes at once with Reduce Motion, even where the browser could travel", () => {
    reduce = true;
    const { seen } = withTransitions();
    order();
    tap("View position");
    expect(screen.getByRole("region", { name: "Distance to liquidation" })).toBeTruthy();
    expect(seen).toEqual([]);
  });
});
