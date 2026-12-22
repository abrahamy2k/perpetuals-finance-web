// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { Decimal } from "@/core/decimal";
import { DEMO_AVAILABLE } from "@/core/demoData";
import { dollars } from "@/core/format";
import type { SendOutcome } from "@/core/send";
import { SendSheet } from "./SendSheet";

const ADDRESS = "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e";

beforeAll(() => {
  // jsdom has no modal dialogs yet.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup(outcome: SendOutcome = "sent") {
  const sent: Decimal[] = [];
  const onClose = vi.fn();
  /** The account behind the sheet: a send leaves its available balance. */
  function Account() {
    const [available, setAvailable] = useState(DEMO_AVAILABLE);
    return (
      <SendSheet
        open
        available={available}
        outcome={outcome}
        onClose={onClose}
        onSent={(total) => {
          sent.push(total);
          setAvailable((current) => current.minus(total));
        }}
      />
    );
  }
  render(<Account />);
  return { sent, onClose };
}

function type(keys: string) {
  for (const key of keys) fireEvent.click(screen.getByRole("button", { name: key === "." ? "Decimal point" : key }));
}

/** The inline note; the amount itself is an <output>, which is also a status. */
function note() {
  return screen.getAllByRole("status").find((element) => element.tagName === "P")?.textContent;
}

function continueButton() {
  return screen.getByRole("button", { name: "Continue" });
}

function toReview() {
  type("250");
  fireEvent.click(continueButton());
  fireEvent.change(screen.getByLabelText(/address$/), { target: { value: ADDRESS } });
  fireEvent.click(continueButton());
}

describe("Send USDC sheet", () => {
  it("validates the amount on the keypad", () => {
    setup();
    expect(continueButton().hasAttribute("disabled")).toBe(true);
    type("4");
    expect(note()).toBe("The smallest send is $5.00.");
    type("2500");
    expect(note()).toContain("You can send up to $1,949.14.");
    expect(continueButton().hasAttribute("disabled")).toBe(true);
    for (let i = 0; i < 5; i += 1) fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    type("250");
    expect(screen.getByLabelText("Amount $250")).toBeTruthy();
    expect(continueButton().hasAttribute("disabled")).toBe(false);
  });

  it("selects the most that leaves room for the fee", () => {
    setup();
    const max = screen.getByRole("button", { name: "Max" });
    fireEvent.click(max);
    expect(max.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByLabelText("Amount $1,949.14")).toBeTruthy();
    expect(note()).toBe("$1.00 network fee comes out of your available balance.");
  });

  it("checks the address before review", () => {
    setup();
    type("250");
    fireEvent.click(continueButton());
    const field = screen.getByLabelText(/address$/);
    fireEvent.change(field, { target: { value: "0x123" } });
    expect(screen.getByText("This is not a valid Arbitrum address. Check it and paste it again.")).toBeTruthy();
    expect(continueButton().hasAttribute("disabled")).toBe(true);
    fireEvent.change(field, { target: { value: ADDRESS } });
    expect(screen.getByText("Valid Arbitrum address")).toBeTruthy();
    expect(continueButton().hasAttribute("disabled")).toBe(false);
  });

  it("reviews, sends and reports the new available balance", () => {
    vi.useFakeTimers();
    const { sent } = setup();
    toReview();
    expect(screen.getByText("$251.00")).toBeTruthy();
    expect(screen.getByText("0x8f3C…A91e")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send $250" }));
    expect(screen.getByRole("button", { name: "Sending…" }).hasAttribute("disabled")).toBe(true);
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("$250.00 sent")).toBeTruthy();
    expect(screen.getByText("$1,699.14")).toBeTruthy();
    expect(sent.map((total) => dollars(total))).toEqual(["$251.00"]);
  });

  it("charges nothing when the send fails, and a retry goes through", () => {
    vi.useFakeTimers();
    const { sent } = setup("notSent");
    toReview();
    fireEvent.click(screen.getByRole("button", { name: "Send $250" }));
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("Nothing was charged. Check your connection.")).toBeTruthy();
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("$250.00 sent")).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it("offers no retry when the result is unknown", () => {
    vi.useFakeTimers();
    const { sent, onClose } = setup("unknown");
    toReview();
    fireEvent.click(screen.getByRole("button", { name: "Send $250" }));
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("We could not confirm this send")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
  });
});
