// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { SPEC_DEMO_MARKETS } from "@/core/demoData";
import type { OrderTicket } from "@/core/ticket";
import { neighbourWeight, projectedStep, rubberBand, RulerEngine, STEP_PX } from "./rulerEngine";
import { LeverageSheet } from "./LeverageSheet";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  // Reduce Motion on: keys and chips land in one frame, so the test needs no animation clock.
  window.matchMedia = (query: string) =>
    ({ matches: query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
});

afterEach(cleanup);

function ticket(symbol: string): OrderTicket {
  const market = SPEC_DEMO_MARKETS.find((m) => m.symbol === symbol);
  if (!market) throw new Error(symbol);
  return { market, direction: "long", kind: { type: "market" }, amountMode: "margin", leverage: 5, autoClose: {} };
}

function setup(symbol = "SOL-USD") {
  const onDone = vi.fn();
  render(<LeverageSheet open ticket={ticket(symbol)} margin={exact("70")} onDone={onDone} onClose={() => {}} />);
  return { onDone, slider: screen.getByRole("slider", { name: "Leverage" }) };
}

describe("Leverage sheet", () => {
  it("opens drawn at the ticket's leverage", () => {
    const { slider } = setup();
    expect(slider.getAttribute("aria-valuenow")).toBe("5");
    expect(slider.getAttribute("aria-valuetext")).toBe("5X. Liquidation price $150.55, 19.5% below. Safe.");
    expect(screen.getByRole("button", { name: "5X" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Size $350.00")).toBeTruthy();
  });

  it("steps with the keyboard and reaches Caution at 19X", () => {
    const { slider } = setup();
    for (let i = 0; i < 14; i += 1) fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider.getAttribute("aria-valuenow")).toBe("19");
    expect(screen.getByText("Caution")).toBeTruthy();
    expect(screen.getByText("Under 5% from liquidation.")).toBeTruthy();
    fireEvent.keyDown(slider, { key: "Home" });
    expect(slider.getAttribute("aria-valuenow")).toBe("1");
  });

  it("shows Danger at the BTC maximum and returns the chosen leverage", () => {
    const { slider, onDone } = setup("BTC-USD");
    fireEvent.click(screen.getByRole("button", { name: "Max, 80X" }));
    expect(slider.getAttribute("aria-valuetext")).toBe("80X. Liquidation price $117,256.65, 0.75% below. Danger.");
    expect(screen.getByText("Danger")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledWith(80);
  });
});

describe("ruler physics", () => {
  it("rubber bands past the ends and projects a fling to a whole step", () => {
    expect(rubberBand(10, 25)).toBe(10);
    expect(rubberBand(0, 25)).toBeGreaterThan(0.5);
    expect(rubberBand(0, 25)).toBeLessThan(1);
    expect(rubberBand(30, 25)).toBeLessThan(26.1);
    expect(projectedStep(10.4, 0, 25)).toBe(10);
    expect(projectedStep(10, 20, 25)).toBe(17);
    expect(projectedStep(20, 40, 25)).toBe(25);
  });

  it("tints only the needle's neighbours", () => {
    expect(neighbourWeight(STEP_PX)).toBe(1);
    expect(neighbourWeight(-STEP_PX)).toBe(1);
    expect(neighbourWeight(0)).toBe(0);
    expect(neighbourWeight(STEP_PX * 0.5)).toBe(0);
    expect(neighbourWeight(STEP_PX * 1.5)).toBe(0);
    expect(neighbourWeight(STEP_PX * 0.75)).toBeCloseTo(0.5, 6);
  });
});

describe("sheet geometry (design-system.md §14.6)", () => {
  it("is 548 at Safe and 576 with a warning, and the ruler never moves", async () => {
    const { sheetHeight, rulerTopFromBottom, cardHeight } = await import("./leverageLayout");
    expect(sheetHeight("safe")).toBe(548);
    expect(sheetHeight("caution")).toBe(576);
    expect(sheetHeight("danger")).toBe(576);
    expect(cardHeight("safe")).toBe(104);
    // On an 874 px screen the ruler top sits at 578 in every state.
    for (const state of ["safe", "caution", "danger"] as const) expect(874 - rulerTopFromBottom(state)).toBe(578);
  });
});

describe("ruler width", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("draws the bar under the needle as soon as the dialog has a width, and again when it changes", () => {
    let report: (width: number) => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          report = (width) => callback([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
        }
        observe() {}
        unobserve() {}
        disconnect = disconnect;
      },
    );
    const root = document.createElement("div");
    for (let i = 1; i <= 25; i += 1) {
      const bar = document.createElement("i");
      bar.dataset.bar = "";
      root.append(bar, document.createElement("span"));
    }
    const engine = new RulerEngine(root, { max: 25, initial: 5, reduceMotion: false, onDetent: () => {} });
    const fifth = root.querySelectorAll<HTMLElement>("[data-bar]")[4];
    for (const width of [374, 386, 304]) {
      report(width);
      expect(Number.parseFloat(fifth?.style.left ?? "")).toBe(width / 2);
    }
    // Closing reports no width: the last drawing stays.
    report(0);
    expect(Number.parseFloat(fifth?.style.left ?? "")).toBe(152);
    engine.destroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
