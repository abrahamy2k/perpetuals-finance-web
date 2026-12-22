// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { dollars } from "@/core/format";
import { seededHistory } from "@/core/history";
import type { CloseEstimate, PositionSnapshot } from "@/core/position";
import { accountSummary, snapshot } from "@/core/position";
import { AddMarginSheet } from "./AddMarginSheet";
import { CloseSheet, closeShareText } from "./CloseSheet";
import { PositionsScreen } from "./PositionsScreen";

beforeAll(() => {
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

const [solPosition, , dogePosition] = DEMO_POSITIONS;
if (!solPosition || !dogePosition) throw new Error("demo positions");
// The demo's opening marks: SOL $187.01 and DOGE $0.2214.
const sol = snapshot(solPosition, exact("187.01"), DEMO_RULES);
const doge = snapshot(dogePosition, exact("0.2214"), DEMO_RULES);
const now = 1_700_000_000_000;

function note() {
  return screen.getAllByRole("status").find((element) => element.tagName === "P")?.textContent;
}

describe("positions list", () => {
  it("lists open positions riskiest first, orders with Cancel, and history", () => {
    const onCancel = vi.fn();
    const snapshots: PositionSnapshot[] = [sol, doge];
    render(
      <PositionsScreen
        snapshots={snapshots}
        account={accountSummary(DEMO_AVAILABLE, snapshots)}
        orders={[]}
        history={seededHistory(now)}
        now={now}
        onOpenPosition={() => {}}
        onCancelOrder={onCancel}
        onTab={() => {}}
        onNewTrade={() => {}}
        stale={false}
      />,
    );
    const rows = screen.getAllByRole("button").filter((b) => /to liquidation/.test(b.textContent ?? ""));
    expect(rows[0]?.textContent).toContain("DOGE-USD");
    expect(rows[0]?.textContent).toContain("Caution");
    expect(rows[1]?.textContent).toContain("SOL-USD");
    expect(rows[1]?.textContent).toContain("+$8.85");
    expect(rows[1]?.textContent).toContain("21.4%");
    expect(screen.getByText("Closed long")).toBeTruthy();
    // The seeded SOL open and the XRP close both read 2d ago (48 h and 54 h).
    expect(screen.getAllByText("· 2d ago")).toHaveLength(2);
  });
});

describe("close sheet", () => {
  it("names the share on the button, and never calls a part the whole or something nothing", () => {
    expect(["0.25", "0.5", "0.75", "1"].map((share) => closeShareText(exact(share)))).toEqual(["25%", "50%", "75%", "100%"]);
    expect(closeShareText(exact("0.996"))).toBe("99%");
    expect(closeShareText(exact("0.99999"))).toBe("99%");
    expect(closeShareText(exact("0.0001"))).toBe("1%");
    expect(closeShareText(exact("0.004"))).toBe("1%");
    expect(closeShareText(exact("0.333"))).toBe("33%");
  });

  it("says one line under the amount, and plain Close while there is nothing valid to close", () => {
    render(<CloseSheet open snapshot={sol} base="SOL" rules={DEMO_RULES} answer="done" onAnswered={() => {}} onClosed={() => {}} onClose={() => {}} />);
    const line = () => document.querySelector("output")!.nextElementSibling!;
    expect(line().textContent).toBe("Back to available $39.33");
    for (let i = 0; i < 8; i += 1) fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(line().textContent).toBe("Of the $350.00 size");
    expect(document.querySelector("output")!.parentElement!.children).toHaveLength(2);
    const submit = screen.getByRole("button", { name: "Close" });
    expect(submit.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "100%" }));
    expect(screen.getByRole("button", { name: "Close 100%" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("closes half by default with the result after fees", () => {
    vi.useFakeTimers();
    const closed: CloseEstimate[] = [];
    render(<CloseSheet open snapshot={sol} base="SOL" rules={DEMO_RULES} answer="done" onAnswered={() => {}} onClosed={(e) => closed.push(e)} onClose={() => {}} />);
    expect(screen.getByText("Back to available $39.33")).toBeTruthy();
    expect(screen.queryByText(/of the \$350\.00 size/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.getByText("+$4.24")).toBeTruthy();
    expect(screen.getByText("Fees, open and close")).toBeTruthy();
    expect(screen.getByText("$0.18")).toBeTruthy();
    expect(screen.getByText("$35.00 margin")).toBeTruthy();
    expect(screen.getByText("$146.84, unchanged")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close 50%" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(closed).toHaveLength(1);
    expect(dollars(closed[0]?.returnedToAvailable ?? exact("0"))).toBe("$39.33");
  });

  it("keeps the figures it was sent with while it leaves, on a position that is already half", () => {
    const sheet = (open: boolean, snapshot: PositionSnapshot) => (
      <CloseSheet open={open} snapshot={snapshot} base="SOL" rules={DEMO_RULES} answer="done" onAnswered={() => {}} onClosed={() => {}} onClose={() => {}} />
    );
    const chosen = () => screen.getAllByRole("button", { pressed: true }).map((chip) => chip.textContent);
    const view = render(sheet(true, sol));
    expect(chosen()).toEqual(["50%"]);
    const half = snapshot({ ...solPosition, margin: solPosition.margin.dividedBy(2), size: solPosition.size.dividedBy(2) }, exact("187.01"), DEMO_RULES);
    view.rerender(sheet(false, half));
    expect(chosen()).toEqual(["50%"]);
    expect(screen.getByText("Back to available $39.33")).toBeTruthy();
  });

  it("drops the liquidation row on a full close, since nothing is left open", () => {
    render(<CloseSheet open snapshot={sol} base="SOL" rules={DEMO_RULES} answer="done" onAnswered={() => {}} onClosed={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "100%" }));
    expect(screen.getByText("+$8.49")).toBeTruthy();
    expect(screen.queryByText("Liquidation price")).toBeNull();
    expect(screen.queryByText("Left open")).toBeNull();
  });

  it("keeps the position unchanged when the close is not filled, and a retry closes it", () => {
    vi.useFakeTimers();
    const onClosed = vi.fn();
    render(<CloseSheet open snapshot={sol} base="SOL" rules={DEMO_RULES} answer="rejected" onAnswered={() => {}} onClosed={onClosed} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Close 50%" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(note()).toBe("Not closed. Your position is unchanged. SOL moved more than 0.5% before it filled.");
    expect(onClosed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});

describe("add margin sheet", () => {
  function setup(answer: "done" | "unknown" = "done") {
    const onAdded = vi.fn();
    render(<AddMarginSheet open snapshot={doge} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer={answer} onAnswered={() => {}} onAdded={onAdded} onClose={() => {}} />);
    return onAdded;
  }
  const type = (keys: string) => {
    for (const key of keys) fireEvent.click(screen.getByRole("button", { name: key === "<" ? "Delete" : key }));
  };

  it("shows before and after for DOGE plus $50", () => {
    vi.useFakeTimers();
    const onAdded = setup();
    type("50");
    expect(screen.getByText("Liquidation at $0.2060")).toBeTruthy();
    expect(screen.getByText("6.9%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add $50" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(onAdded.mock.calls.map(([a]) => dollars(a))).toEqual(["$50.00"]);
  });

  it("refuses more than available or more than the size", () => {
    setup();
    type("2500");
    expect(note()).toBe("You have $1,950.14 available. Add funds or lower the amount.");
    type("<<<<1900");
    expect(note()).toBe("You can add up to $1,800.00. Margin cannot be more than the $2,000.00 size.");
  });

  it("keeps checking when the answer is unknown, then applies it", () => {
    vi.useFakeTimers();
    const onAdded = setup("unknown");
    type("50");
    fireEvent.click(screen.getByRole("button", { name: "Add $50" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(note()).toBe("We could not confirm this change. It may have gone through. Checking your position.");
    act(() => vi.advanceTimersByTime(3000));
    expect(onAdded).toHaveBeenCalledTimes(1);
  });
});
