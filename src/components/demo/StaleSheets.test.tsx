// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { exact } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { createMarketData } from "@/core/live";
import { snapshot } from "@/core/position";
import type { OrderTicket } from "@/core/ticket";
import { orderPreview } from "@/core/ticket";
import { AddMarginSheet } from "./AddMarginSheet";
import { AutoCloseSheet } from "./AutoCloseSheet";
import { CloseSheet } from "./CloseSheet";
import { ReviewSheet } from "./ReviewSheet";
import { SendSheet } from "./SendSheet";
import { STALE_WRITES } from "./Sheet";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(cleanup);

const sol = snapshot(DEMO_POSITIONS[0]!, exact("187.01"), DEMO_RULES);
const market = createMarketData({ source: "demo", seed: 7n }).markets().find((m) => m.symbol === "SOL-USD")!;
const ticket: OrderTicket = {
  market: { ...market, change24h: exact("0") },
  direction: "long",
  kind: { type: "market" },
  amountMode: "margin",
  leverage: 5,
  autoClose: {},
};
const noop = () => {};
const disabled = (name: string | RegExp) => screen.getByRole("button", { name }).hasAttribute("disabled");

describe("writes pause inside an open sheet while the market is Stale (live-data.md §7)", () => {
  it("Review: Open long is disabled and says why", () => {
    const { rerender } = render(
      <ReviewSheet open market={market} preview={orderPreview(ticket, exact("70"), DEMO_RULES)} answer="filled" onAnswered={noop} onOpened={noop} onDone={noop} onView={noop} onClose={noop} />,
    );
    expect(disabled(/^Open long/)).toBe(false);
    rerender(
      <ReviewSheet open market={market} preview={orderPreview(ticket, exact("70"), DEMO_RULES)} answer="filled" onAnswered={noop} onOpened={noop} onDone={noop} onView={noop} onClose={noop} stale />,
    );
    expect(disabled(/^Open long/)).toBe(true);
    expect(screen.getByText(STALE_WRITES)).toBeTruthy();
  });

  it("Close: the close is disabled", () => {
    render(<CloseSheet open snapshot={sol} base="SOL" rules={DEMO_RULES} answer="done" onAnswered={noop} onClosed={noop} onClose={noop} stale />);
    expect(disabled(/^Close 50%/)).toBe(true);
    expect(screen.getByText(STALE_WRITES)).toBeTruthy();
  });

  it("Add margin: the add is disabled", () => {
    render(<AddMarginSheet open snapshot={sol} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={noop} onAdded={noop} onClose={noop} stale />);
    fireEvent.click(screen.getByRole("button", { name: "5" }));
    fireEvent.click(screen.getByRole("button", { name: "0" }));
    expect(disabled("Add $50")).toBe(true);
    expect(screen.getByText(STALE_WRITES)).toBeTruthy();
  });

  it("Auto close: Set and Remove are disabled", () => {
    render(
      <AutoCloseSheet
        open
        isLimit={false}
        current={sol.position.autoClose}
        basis={{ direction: "long", referencePrice: exact("187.01"), leverage: 5, liquidationPrice: sol.liquidationPrice, size: exact("350"), entryPrice: exact("182.40") }}
        onSet={noop}
        onClose={noop}
        stale
      />,
    );
    expect(disabled("Set")).toBe(true);
    expect(disabled("Remove")).toBe(true);
    expect(screen.getByText(STALE_WRITES)).toBeTruthy();
  });

  it("Send: the send is disabled at review", () => {
    render(<SendSheet open available={DEMO_AVAILABLE} outcome="sent" onSent={noop} onClose={noop} stale />);
    for (const key of "250") fireEvent.click(screen.getByRole("button", { name: key }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText(/address$/), { target: { value: "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(disabled("Send $250")).toBe(true);
    expect(screen.getByText(STALE_WRITES)).toBeTruthy();
  });
});
