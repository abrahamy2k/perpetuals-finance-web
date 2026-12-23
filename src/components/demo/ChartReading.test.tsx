// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { PRESS_MS, TAP_HOLD_MS } from "./ChartPlot";
import { createChartTouch } from "./chartTouch";
import { PriceChart } from "./PriceChart";
import type { PricePoint } from "./priceHistory";
import { PriceReading } from "./PriceReading";

const NOW = new Date(2026, 11, 22, 14, 32).getTime();
/** Two hours, one point a minute, one dollar a point: the hour starts at 159 and ends at 220. */
const series: PricePoint[] = Array.from({ length: 121 }, (_, i) => ({ t: NOW - (120 - i) * 60_000, p: 100 + i }));

function Market({ points = series, now = NOW, live = "220", onScreenRender }: { readonly points?: readonly PricePoint[]; readonly now?: number; readonly live?: string; readonly onScreenRender?: () => void }) {
  const [touch] = useState(createChartTouch);
  onScreenRender?.();
  return (
    <>
      <PriceReading touch={touch} price={exact(live)} change={exact("0.05")} />
      <PriceChart points={points} now={now} label="SOL-USD price" touch={touch} />
      <p>Outside</p>
    </>
  );
}

const slider = () => screen.getByRole("slider");
const big = () => screen.getByRole("region", { name: "Price" }).textContent;
const label = () => document.querySelector("[data-chart-point='on']")?.textContent;
const finger = { pointerType: "touch", pointerId: 1 };
/** The plot is 610 px wide: 10 px a point on the one hour range, whose left anchor is the point at 61 minutes. */
const at = (point: number) => ({ clientX: point * 10, clientY: 50 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, right: 610, width: 610, top: 0, bottom: 168, height: 168, x: 0, y: 0, toJSON: () => ({}) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("reading a market's chart", () => {
  it("shows nothing and changes nothing until it is touched", () => {
    render(<Market />);
    expect(big()).toBe("$220.00+5.00%");
    expect(label()).toBeUndefined();
    expect(slider().getAttribute("aria-label")).toBe("Price over the last hour");
    expect(slider().getAttribute("aria-valuetext")).toBe("$220.00 at 14:32");
  });

  it("follows the mouse: the big price, the change from the start of the range and the time", () => {
    render(<Market />);
    fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(31) });
    expect(big()).toBe("$190.00 at 14:02+19.50%");
    expect(label()).toBe("14:02");
    expect(slider().getAttribute("aria-valuetext")).toBe("$190.00 at 14:02");
    expect(slider().getAttribute("aria-valuenow")).toBe("31");
    fireEvent.pointerLeave(slider(), { pointerType: "mouse" });
    expect(big()).toBe("$220.00+5.00%");
    expect(label()).toBeUndefined();
  });

  it("reads while the finger is down and moves sideways, and returns to now on release", () => {
    render(<Market />);
    fireEvent.pointerDown(slider(), { ...finger, ...at(10) });
    expect(label()).toBeUndefined();
    fireEvent.pointerMove(slider(), { ...finger, ...at(12) });
    expect(label()).toBe("13:43");
    fireEvent.pointerMove(slider(), { ...finger, ...at(40) });
    expect(label()).toBe("14:11");
    fireEvent.pointerUp(slider(), { ...finger, ...at(40) });
    expect(label()).toBeUndefined();
    expect(big()).toBe("$220.00+5.00%");
  });

  it("reads after a press, and lets go when the page takes the gesture to scroll", () => {
    render(<Market />);
    fireEvent.pointerDown(slider(), { ...finger, ...at(10) });
    fireEvent.pointerCancel(slider(), finger);
    act(() => vi.advanceTimersByTime(PRESS_MS + 10));
    expect(label()).toBeUndefined();
    fireEvent.pointerDown(slider(), { ...finger, ...at(10) });
    act(() => vi.advanceTimersByTime(PRESS_MS));
    expect(label()).toBe("13:41");
    fireEvent.pointerCancel(slider(), finger);
    expect(label()).toBeUndefined();
  });

  it("keeps a tap's point 2.5 s", () => {
    render(<Market />);
    fireEvent.pointerDown(slider(), { ...finger, ...at(31) });
    fireEvent.pointerUp(slider(), { ...finger, ...at(31) });
    fireEvent.pointerLeave(slider(), finger);
    act(() => vi.advanceTimersByTime(TAP_HOLD_MS - 1));
    expect(label()).toBe("14:02");
    act(() => vi.advanceTimersByTime(1));
    expect(label()).toBeUndefined();
    expect(big()).toBe("$220.00+5.00%");
  });

  it("lets a second tap start the 2.5 s again, and a tap outside end them", () => {
    render(<Market />);
    const tap = (point: number) => {
      fireEvent.pointerDown(slider(), { ...finger, ...at(point) });
      fireEvent.pointerUp(slider(), { ...finger, ...at(point) });
    };
    tap(31);
    act(() => vi.advanceTimersByTime(2000));
    tap(41);
    act(() => vi.advanceTimersByTime(2000));
    expect(label()).toBe("14:12");
    fireEvent.pointerDown(screen.getByText("Outside"), finger);
    expect(label()).toBeUndefined();
  });

  it("moves with the keys, from the last point, and leaves with Escape and with focus", () => {
    render(<Market />);
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    expect(label()).toBe("14:31");
    fireEvent.keyDown(slider(), { key: "ArrowLeft", shiftKey: true });
    expect(label()).toBe("14:21");
    fireEvent.keyDown(slider(), { key: "ArrowRight" });
    expect(label()).toBe("14:22");
    fireEvent.keyDown(slider(), { key: "Home" });
    expect(big()).toBe("$159.00 at 13:310.00%");
    fireEvent.keyDown(slider(), { key: "End" });
    expect(label()).toBe("14:32");
    fireEvent.keyDown(slider(), { key: "Escape" });
    expect(label()).toBeUndefined();
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    fireEvent.blur(slider());
    expect(label()).toBeUndefined();
    expect(fireEvent.keyDown(slider(), { key: "Tab" })).toBe(true);
  });

  it("holds the series still while it is read, and shows the live one after", () => {
    const view = render(<Market />);
    const line = () => view.container.querySelectorAll("svg path")[1]!.getAttribute("d");
    fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(31) });
    const drawn = line();
    const later = NOW + 5 * 60_000;
    view.rerender(<Market points={[...series, { t: later, p: 400 }]} now={later} live="400" />);
    expect(line()).toBe(drawn);
    expect(big()).toBe("$190.00 at 14:02+19.50%");
    fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(32) });
    expect(label()).toBe("14:03");
    fireEvent.pointerLeave(slider(), { pointerType: "mouse" });
    expect(line()).not.toBe(drawn);
    expect(big()).toBe("$400.00+5.00%");
  });

  it("clears the reading when the range changes", () => {
    render(<Market />);
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    fireEvent.click(screen.getByRole("button", { name: "15m" }));
    expect(label()).toBeUndefined();
    expect(slider().getAttribute("aria-label")).toBe("Price over the last 15 minutes");
    expect(slider().getAttribute("aria-valuemax")).toBe("16");
  });

  it("does nothing with one point or none", () => {
    render(<Market points={series.slice(-1)} />);
    expect(screen.queryByRole("slider")).toBeNull();
    cleanup();
    render(<Market points={[]} />);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("renders the screen when a reading starts and ends, never as it moves", () => {
    const screenRender = vi.fn();
    render(<Market onScreenRender={screenRender} />);
    fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(10) });
    screenRender.mockClear();
    for (let point = 11; point < 50; point += 1) fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(point) });
    expect(label()).toBe("14:20");
    expect(screenRender).not.toHaveBeenCalled();
  });

  it("does not draw the series again as the finger moves", () => {
    const { container } = render(<Market />);
    fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(10) });
    const changed: string[] = [];
    const observer = new MutationObserver((records) => records.forEach((r) => changed.push(r.target.nodeName)));
    observer.observe(container.querySelector("svg g")!, { attributes: true, childList: true, subtree: true });
    for (let point = 11; point < 50; point += 1) fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(point) });
    observer.takeRecords().forEach((r) => changed.push(r.target.nodeName));
    observer.disconnect();
    expect(changed).toEqual([]);
  });
});

describe("reading a position's chart", () => {
  const references = { entry: exact("182.40"), liquidation: exact("146.832"), direction: "long", danger: false } as const;

  it("carries the price in the label, and keeps the liquidation distance live", () => {
    const view = render(<PriceChart points={series} now={NOW} label="SOL-USD price" references={{ ...references, mark: exact("220") }} />);
    fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(31) });
    expect(label()).toBe("$190.00 · 14:02");
    expect(screen.getByText("Liquidation $146.84 · 33.2% below")).toBeTruthy();
    view.rerender(<PriceChart points={series} now={NOW} label="SOL-USD price" references={{ ...references, mark: exact("200") }} />);
    expect(screen.getByText("Liquidation $146.84 · 26.5% below")).toBeTruthy();
    expect(label()).toBe("$190.00 · 14:02");
  });

  it("keeps another day on the same line, inside the plot, and gives it the room of an entry label at the top", () => {
    const night = new Date(2026, 11, 22, 0, 30).getTime();
    const points = Array.from({ length: 61 }, (_, i) => ({ t: night - (60 - i) * 60_000, p: 180 - i / 60 }));
    render(<PriceChart points={points} now={night} label="SOL-USD price" references={{ ...references, mark: exact("179") }} />);
    const entry = screen.getByText("Entry $182.40");
    expect(entry.className).not.toContain("opacity-0");
    fireEvent.pointerMove(slider(), { pointerType: "mouse", ...at(10) });
    expect(label()).toBe("$179.83 · Yesterday 23:40");
    expect(slider().getAttribute("aria-valuetext")).toBe("$179.83 yesterday at 23:40");
    expect(entry.className).toContain("opacity-0");
    // Past the middle it cannot stand beside the line whole: it stays inside the plot instead of breaking.
    const shown = document.querySelector<HTMLElement>("[data-chart-point] > :last-child");
    expect(shown?.className).toContain("whitespace-nowrap");
    expect(shown?.style.left).toMatch(/^min\(.*100% - \d+/);
  });
});
