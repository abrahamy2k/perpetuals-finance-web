// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import type { PositionSnapshot } from "@/core/position";
import { accountSummary, snapshot } from "@/core/position";
import { PositionsScreen } from "./PositionsScreen";

const [solPosition, , dogePosition] = DEMO_POSITIONS;
if (!solPosition || !dogePosition) throw new Error("demo positions");
const sol = snapshot(solPosition, exact("187.01"), DEMO_RULES);
const doge = (mark: string) => snapshot(dogePosition, exact(mark), DEMO_RULES);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const onOpen = vi.fn();
const screenWith = (snapshots: readonly PositionSnapshot[]) => (
  <PositionsScreen
    snapshots={snapshots}
    account={accountSummary(DEMO_AVAILABLE, snapshots)}
    orders={[]}
    history={[]}
    now={1_700_000_000_000}
    onOpenPosition={onOpen}
    onCancelOrder={() => {}}
    onTab={() => {}}
    onNewTrade={() => {}}
    status={undefined}
  />
);
const button = (symbol: string) => screen.getByRole("button", { name: new RegExp(symbol) });
const form = (symbol: string) => button(symbol).closest("li")?.dataset.form;
const order = () => [...document.querySelectorAll('li[data-form="card"], li[data-form="row"]')].map((item) => item.textContent?.match(/^\w+/)?.[0]);

describe("the form of an open position", () => {
  it("is a card with its liquidation price in Caution and Danger, and a quiet row without it in Safe", () => {
    render(screenWith([sol, doge("0.2214")]));
    expect(form("DOGE")).toBe("card");
    expect(button("DOGE").textContent).toContain("to liquidation at $0.2118");
    expect(form("SOL")).toBe("row");
    expect(button("SOL").textContent).toContain("21.4% to liquidation");
    expect(button("SOL").textContent).not.toContain("$146.84");
    expect(order()).toEqual(["DOGE", "SOL"]);
  });

  it("changes as the state does, keeping the keyboard's focus, and says no word the price does not support", () => {
    const view = render(screenWith([sol, doge("0.2260")]));
    expect(form("DOGE")).toBe("row");
    button("DOGE").focus();
    view.rerender(screenWith([sol, doge("0.2227")]));
    expect(form("DOGE")).toBe("card");
    expect(button("DOGE").textContent).toContain("Caution · under 5%");
    expect(document.activeElement).toBe(button("DOGE"));
    // 5.2%: not yet back through the band, so the card stays; it is no longer under 5%.
    view.rerender(screenWith([sol, doge("0.2234")]));
    expect(form("DOGE")).toBe("card");
    expect(button("DOGE").textContent).not.toContain("Caution");
    view.rerender(screenWith([sol, doge("0.2244")]));
    expect(form("DOGE")).toBe("row");
  });

  it("says what the buffer says now on a card it still holds", () => {
    const at = (mark: string) => snapshot(solPosition, exact(mark), DEMO_RULES);
    const label = () => button("SOL").querySelector(".min-h-16");
    // Held in Caution with 52% of its buffer left: no longer over half lost, so the line is empty.
    const view = render(screenWith([at("164.30")]));
    expect(label()?.textContent).toBe("· Caution · over half lost");
    view.rerender(screenWith([at("165.40")]));
    expect(form("SOL")).toBe("card");
    expect(label()?.textContent).toBe("");
    view.rerender(screenWith([at("166.44")]));
    expect(form("SOL")).toBe("row");
    // Held in Danger with 22% left: the word is Caution's, in grey, without the triangle.
    view.rerender(screenWith([at("153.60"), doge("0.2214")]));
    expect(label()?.textContent).toBe("· Danger");
    expect(label()?.querySelector("svg")).toBeTruthy();
    view.rerender(screenWith([at("154.70"), doge("0.2214")]));
    expect(label()?.textContent).toBe("· Caution · over half lost");
    expect(label()?.querySelector("svg, .text-risk-danger")).toBeNull();
    // And it keeps its place above a position in Caution that is closer to liquidation.
    expect(order()).toEqual(["SOL", "DOGE"]);
  });

  it("waits while a finger is on the list, so the tap opens what was under it", () => {
    vi.useFakeTimers();
    const view = render(screenWith([sol, doge("0.2260")]));
    const touched = button("SOL");
    fireEvent.touchStart(touched);
    view.rerender(screenWith([sol, doge("0.2214")]));
    expect(form("DOGE")).toBe("row");
    // The reading itself is never held back.
    expect(button("DOGE").textContent).toContain("4.3%");
    fireEvent.touchEnd(touched);
    fireEvent.click(touched);
    expect(onOpen).toHaveBeenLastCalledWith(solPosition.id);
    expect(form("DOGE")).toBe("row");
    act(() => vi.advanceTimersByTime(240));
    expect(form("DOGE")).toBe("card");
  });

  it("takes a position out and lets a new one in", () => {
    const view = render(screenWith([sol]));
    view.rerender(screenWith([doge("0.2214")]));
    expect(order()).toEqual(["DOGE"]);
    view.rerender(screenWith([]));
    expect(order()).toEqual([]);
    expect(screen.getByText(/No open positions/)).toBeTruthy();
  });
});
