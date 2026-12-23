// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Decimal } from "@/core/decimal";
import { exact } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { snapshot } from "@/core/position";
import { AddMarginSheet } from "./AddMarginSheet";
import { DemoRoot } from "./DemoRoot";
import { SendSheet } from "./SendSheet";

/** The balance moves while a sheet is open (a limit fills, a late write clears): every figure and rule uses the new one. */

const ADDRESS = "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e";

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
/** Real time moves in one second pieces, so React draws between two events that are apart. */
const pass = (seconds: number) => {
  for (let i = 0; i < seconds; i += 1) wait(1000);
};
const sheet = () => within(document.querySelector("dialog[open]") as HTMLElement);
const press = (name: string | RegExp) => {
  const open = document.querySelector("dialog[open]");
  const button = (open ? within(open as HTMLElement) : screen).getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
  wait(200);
};
const keys = (text: string) => {
  for (const key of text) press(key === "." ? "Decimal point" : key);
};
const activity = () =>
  within(screen.getByRole("heading", { name: "USDC activity" }).parentElement as HTMLElement).getAllByRole("listitem").map((row) => row.textContent);

function visit(props: Partial<ComponentProps<typeof DemoRoot>> = {}) {
  vi.useFakeTimers();
  render(
    <DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" resolveAfterMs={8000} {...props} />,
  );
  wait(50);
}

/** $70 at 5X, resting at `price`. */
function placeLimit(asset: string, price: string) {
  press("Trade");
  fireEvent.change(sheet().getByPlaceholderText("Search"), { target: { value: asset } });
  press(new RegExp(`^${asset}`));
  wait(600);
  if (!screen.queryByRole("button", { name: /^Leverage 5X/ })) throw new Error("The ticket does not open at 5X");
  press("Limit");
  keys(price);
  press("Margin $0, type with the keypad");
  keys("70");
  press("Review");
  press(/^Place limit long/);
  wait(1500);
  press("Done");
  press("Home");
}

function toSendReview(amount: string | "Max") {
  press("Send");
  if (amount === "Max") press("Max");
  else keys(amount);
  press("Continue");
  fireEvent.change(sheet().getByLabelText(/address$/), { target: { value: ADDRESS } });
  press("Continue");
}

describe("Send while the balance moves", () => {
  it("a limit that fills while Send is open: the result, Wallet and the rows agree", () => {
    visit({ move: { symbol: "SOL-USD", price: "180.00", afterMs: 20_000 } });
    placeLimit("SOL", "180");
    toSendReview("250");
    pass(20);
    press("Send $250");
    wait(1200);
    // $1,950.14 less the $70.00 reserved, the $0.18 fee at the fill and the $251.00 sent.
    expect(screen.getByRole("heading", { name: "$250.00 sent" })).toBeTruthy();
    expect(sheet().getByText("Available").nextElementSibling?.textContent).toBe("$1,628.96");
    press("Done");
    press("Wallet");
    expect(screen.getAllByText("$1,628.96").length).toBeGreaterThan(0);
    expect(activity().slice(0, 2)).toEqual([
      expect.stringMatching(/^Sent USDC.*−\$251\.00/),
      expect.stringMatching(/^Limit long filled.*−\$0\.18/),
    ]);
  });

  it("the most you can send follows the balance: a fill that takes its fee brings the amount back", () => {
    visit({ move: { symbol: "SOL-USD", price: "180.00", afterMs: 20_000 } });
    placeLimit("SOL", "180");
    toSendReview("Max");
    expect(sheet().getByRole("button", { name: "Send $1,879.14" })).toBeTruthy();
    pass(20);
    expect(sheet().queryByRole("button", { name: /^Send \$/ })).toBeNull();
    expect(sheet().getByText("$1,879.96 available")).toBeTruthy();
    expect(sheet().getByText(/^You can send up to \$1,878\.96, plus/)).toBeTruthy();
    // The new most goes through, with the address kept.
    press("Max");
    press("Continue");
    press("Continue");
    press("Send $1,878.96");
    wait(1200);
    expect(sheet().getByText("Available").nextElementSibling?.textContent).toBe("$0.00");
  });

  it("nothing is sent when the balance stops covering it as the answer comes", () => {
    vi.useFakeTimers();
    const sent: Decimal[] = [];
    const at = (available: Decimal) => (
      <SendSheet open available={available} outcome="sent" onClose={() => {}} onSent={(total) => sent.push(total)} />
    );
    const { rerender } = render(at(DEMO_AVAILABLE));
    keys("250");
    press("Continue");
    fireEvent.change(sheet().getByLabelText(/address$/), { target: { value: ADDRESS } });
    press("Continue");
    press("Send $250");
    rerender(at(exact("200.00")));
    wait(1200);
    expect(sent).toHaveLength(0);
    expect(sheet().getByText(/^You can send up to \$199\.00, plus/)).toBeTruthy();
  });

  it("two changes before the next frame both count: funds that clear as a send goes out", () => {
    visit({ addFundsOutcome: "unknown" });
    press("Add funds");
    press("$500");
    press("Add $500");
    wait(1500);
    press("View wallet");
    toSendReview("250");
    press("Send $250");
    // One batch: the send's answer and the late funds, with no draw between them.
    wait(8000);
    expect(sheet().getByText("Available").nextElementSibling?.textContent).toBe("$2,199.14");
  });
});

describe("other writes while the balance moves", () => {
  it("Add margin adds nothing when available stops covering it, and says why", () => {
    vi.useFakeTimers();
    const added: Decimal[] = [];
    const doge = DEMO_POSITIONS.find((p) => p.id === "demo-doge-long") ?? DEMO_POSITIONS[0]!;
    const at = (available: Decimal) => (
      <AddMarginSheet
        open
        snapshot={snapshot(doge, exact("0.2150"), DEMO_RULES)}
        available={available}
        rules={DEMO_RULES}
        answer="done"
        onAnswered={() => {}}
        onAdded={(amount) => added.push(amount)}
        onClose={() => {}}
      />
    );
    const { rerender } = render(at(exact("27.00")));
    press("Leave Danger $27");
    press("Add $27");
    rerender(at(exact("26.82")));
    wait(1000);
    expect(added).toHaveLength(0);
    expect(sheet().getByText("More than you have available.")).toBeTruthy();
    expect(sheet().getByRole("button", { name: "Add $27" }).hasAttribute("disabled")).toBe(true);
  });

  it("an order is not placed when a fill leaves too little for it as the answer comes", () => {
    visit({ move: { symbol: "SOL-USD", price: "180.00", afterMs: 60_000 } });
    const started = Date.now();
    placeLimit("SOL", "180");
    press("Trade");
    fireEvent.change(sheet().getByPlaceholderText("Search"), { target: { value: "XRP" } });
    press(/^XRP/);
    wait(600);
    // $1,880.02 with its fee, of $1,880.14.
    keys("1877.2");
    press("Review");
    while (Date.now() - started < 59_500) wait(100);
    press(/^Open long/);
    // The limit fills between the tap and the answer, with a draw in between.
    for (let i = 0; i < 12; i += 1) wait(100);
    expect(sheet().getByText("Not placed. Nothing was charged.")).toBeTruthy();
    expect(sheet().getByText("You have $1,879.96 available. This order needs $1,880.02 with its fee.")).toBeTruthy();
  });
});
