// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BANNER_GAP, ConfirmationBanner } from "./ConfirmationBanner";
import { DemoRoot } from "./DemoRoot";
import { FOOT_PROPERTY } from "./frame";

/** What stands at the foot of a screen, as tall as the browser draws it: the dock with its fade, or its buttons. */
const DOCK = 144;
const BUTTONS = 106;

beforeEach(() => {
  vi.useFakeTimers();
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
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function height(this: HTMLElement) {
    return { dock: DOCK, foot: BUTTONS }[this.dataset.fieldSlice ?? ""] ?? 0;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string | RegExp) => {
  const button = screen.getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
  wait(700);
};
const covered = (host: HTMLElement = document.documentElement) => host.style.getPropertyValue(FOOT_PROPERTY);

describe("what has the focus stops above the foot", () => {
  it("knows how much of it is covered, on every screen and on an ending", () => {
    render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" />);
    wait(50);
    expect(covered()).toBe(`${DOCK}px`);
    for (const name of ["Markets", "Wallet", "Positions"]) {
      tap(name);
      expect(covered(), name).toBe(`${DOCK}px`);
    }
    tap(/^SOL-USD/);
    expect(covered()).toBe(`${BUTTONS}px`);
    tap("Back");
    expect(covered()).toBe(`${DOCK}px`);
    tap("Markets");
    tap(/^SOL/);
    expect(covered()).toBe(`${BUTTONS}px`);
    tap("Long");
    expect(covered()).toBe(`${BUTTONS}px`);
    tap("7");
    tap("0");
    tap("Review");
    tap(/^Open long/);
    wait(3000);
    const ending = document.querySelector<HTMLElement>(".demo-outcome");
    if (!ending) throw new Error("No ending");
    expect(covered(ending)).toBe(`${BUTTONS}px`);
  });

  it("covers nothing where the foot scrolls with the screen, and leaves nothing behind", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(0);
    const { unmount } = render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" />);
    wait(50);
    expect(covered()).toBe("0px");
    unmount();
    expect(covered()).toBe("");
  });

  it("is the room the browser leaves when it brings the focus into view, and not for what stands on the foot", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/:where\(\.demo-screen, \.demo-outcome\) :where\([^)]*button[^)]*\[tabindex\][^)]*\) \{\s*scroll-margin-bottom: calc\(var\(--demo-foot, 0px\) \+ var\(--demo-banner-space, 0px\) \+ 8px\);/);
    expect(css).toMatch(/:is\(\[data-field-slice="dock"\], \[data-field-slice="foot"\]\) ~ \* \* \{\s*scroll-margin-bottom: 0;/);
  });
});

describe("a notice that waits", () => {
  it("goes to the foot of the next screen when the screen changes", () => {
    const foot = (top: number) => {
      const anchor = document.createElement("div");
      anchor.dataset.bannerAnchor = "";
      anchor.getBoundingClientRect = () => ({ top }) as DOMRect;
      document.querySelector("[data-banner-anchor]")?.remove();
      document.body.append(anchor);
    };
    const notice = { text: "DOGE long liquidated.", key: 1, tone: "liquidated" } as const;
    const at = () => (screen.getByRole("status").parentElement as HTMLElement).style.bottom;
    foot(window.innerHeight - 320);
    const { rerender } = render(<ConfirmationBanner confirmation={notice} screen="ticket" onDone={() => {}} />);
    expect(at()).toBe(`${320 + BANNER_GAP}px`);
    foot(window.innerHeight - 96);
    rerender(<ConfirmationBanner confirmation={notice} screen="home" onDone={() => {}} />);
    expect(at()).toBe(`${96 + BANNER_GAP}px`);
    document.querySelector("[data-banner-anchor]")?.remove();
  });
});

describe("text that waits in a sheet", () => {
  it("is in secondary, which holds 4.5 to 1 over the light behind the sheet", () => {
    render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" />);
    wait(50);
    tap("Positions");
    tap(/^SOL-USD/);
    tap("Edit");
    const sheet = within(screen.getByRole("dialog", { name: "Auto close" }));
    for (const field of sheet.getAllByRole("textbox")) expect(field.className).toContain("placeholder:text-text-secondary");
    for (const side of ["takeProfit", "stopLoss"]) expect(document.getElementById(`${side}-note`)?.className).toContain("text-text-secondary");
  });
});
