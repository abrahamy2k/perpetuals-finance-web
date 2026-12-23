import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { vi } from "vitest";
import { DemoRoot } from "./DemoRoot";

/** A visit to the whole demo, for the tests that go through it as a person does. */

/** What jsdom does not have. Reduced motion, so a wait is only ever for the demo itself. */
export function setUpVisit() {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = (query: string) =>
    ({ matches: query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => {};
}

export function endVisit() {
  cleanup();
  vi.useRealTimers();
}

/** Time in pieces of at most a second, so React draws between two events that are apart. */
export function wait(ms: number) {
  for (let left = ms; left > 0; left -= 1000) act(() => vi.advanceTimersByTime(Math.min(left, 1000)));
}

export function visit(props: Partial<ComponentProps<typeof DemoRoot>> = {}) {
  render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" resolveAfterMs={8000} {...props} />);
  wait(50);
}

export const openDialog = () => document.querySelector<HTMLElement>("dialog[open]");
/** The sheet that is open. */
export function sheet() {
  const open = openDialog();
  if (!open) throw new Error("No sheet is open");
  return within(open);
}

/** The last button of that name, in the sheet that is open or on the screen. */
export function button(name: string | RegExp): HTMLButtonElement {
  const open = openDialog();
  const found = (open ? within(open) : screen).getAllByRole<HTMLButtonElement>("button", { name }).at(-1);
  if (!found) throw new Error(`No button ${String(name)}`);
  return found;
}

export function tap(name: string | RegExp) {
  fireEvent.click(button(name));
  wait(100);
}

export function keys(text: string) {
  for (const key of text) tap(key === "." ? "Decimal point" : key);
}

/** The ticket of a market, from the Trade picker. */
export function openTicket(asset: string) {
  tap("Trade");
  fireEvent.change(sheet().getByRole("searchbox"), { target: { value: asset } });
  tap(new RegExp(`^${asset}`));
  wait(600);
}

/** A limit long of $70 resting at `price`; ends on the screen its Done goes to. */
export function restLimit(asset: string, price: string, margin = "70") {
  openTicket(asset);
  tap("Limit");
  keys(price);
  tap("Margin $0, type with the keypad");
  keys(margin);
  tap("Review");
  tap(/^Place limit long/);
  wait(1300);
  tap("Done");
  wait(600);
}

export const bannerText = () => document.querySelector(".demo-banner")?.textContent ?? undefined;
export const heading = () => screen.getAllByRole("heading", { level: 1 }).at(-1)?.textContent;
