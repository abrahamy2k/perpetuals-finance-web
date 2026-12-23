// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import type { ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { contextReading } from "@/core/contextPanel";
import { DEMO_AVAILABLE, DEMO_POSITIONS, DEMO_RULES } from "@/core/demoData";
import { snapshot } from "@/core/position";
import { AddMarginSheet } from "./AddMarginSheet";
import { BANNER_SPACE_PROPERTY } from "./ConfirmationBanner";
import { ContextPanel } from "./ContextPanel";
import { DemoRoot } from "./DemoRoot";
import { RESULT_MS } from "./motion";
import { PriceChart } from "./PriceChart";
import type { PricePoint } from "./priceHistory";

/** The cash ledger, the position detail's bar and chart, the ticket title, the room coming back, the context panel. */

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
  document.documentElement.style.removeProperty(BANNER_SPACE_PROPERTY);
});

const position = (id: string) => DEMO_POSITIONS.find((p) => p.id === id) ?? DEMO_POSITIONS[0]!;

function renderRoot(props: Partial<ComponentProps<typeof DemoRoot>> = {}) {
  vi.useFakeTimers();
  render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" {...props} />);
  act(() => vi.advanceTimersByTime(50));
}
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string | RegExp) => {
  const button = screen.getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
  wait(600);
};

describe("the Wallet ledger reconciles with available", () => {
  it("reads the seeded rows as changes in available, with what is inside them", () => {
    renderRoot();
    tap("Wallet");
    const activity = screen.getByRole("heading", { name: "USDC activity" }).parentElement as HTMLElement;
    expect(within(activity).getAllByText("−$70.18").length).toBeGreaterThan(0);
    expect(within(activity).getAllByText("Incl. $0.18 fee").length).toBeGreaterThan(0);
    expect(within(activity).getByText("−$150.75")).toBeTruthy();
    expect(within(activity).getByText("+$134.77")).toBeTruthy();
    expect(within(activity).getByText("After $0.52 fee")).toBeTruthy();
    expect(within(activity).getByText("Margin and result back")).toBeTruthy();
  });

  it("an open moves available by margin and fee, and its row says so", () => {
    renderRoot();
    tap("Trade");
    fireEvent.click(within(screen.getByRole("dialog", { name: /Trade/i })).getAllByRole("button", { name: /^SOL/ })[0]!);
    wait(600);
    for (const key of "70") tap(key);
    tap("Review");
    tap(/^Open long/);
    wait(1600);
    tap("Done");
    tap("Wallet");
    expect(screen.getAllByText("$1,879.96").length).toBeGreaterThan(0);
    const activity = screen.getByRole("heading", { name: "USDC activity" }).parentElement as HTMLElement;
    const first = within(activity).getAllByRole("listitem")[0]!;
    expect(first.textContent).toContain("Opened SOL long");
    expect(first.textContent).toContain("−$70.18");
    expect(first.textContent).toContain("Incl. $0.18 fee");
  });

  it("history results are the sum of the cash rows", () => {
    renderRoot();
    tap("Positions");
    expect(screen.getByText("+$34.27")).toBeTruthy();
    expect(screen.getByText("−$5.65")).toBeTruthy();
  });
});

describe("the position detail while Stale", () => {
  it("puts the paused line in a band above hollow, focusable, described actions", () => {
    renderRoot({ feed: "stale" });
    wait(45_000);
    tap("Positions");
    fireEvent.click(screen.getAllByRole("button", { name: /SOL-USD/ })[0]!);
    wait(600);
    const footer = document.querySelector("footer") as HTMLElement;
    const band = within(footer).getByText("Prices delayed. Trading resumes when prices update.");
    const actions = within(footer).getAllByRole("button");
    expect(actions.map((b) => b.textContent)).toEqual(["Add margin", "Close"]);
    for (const action of actions) {
      expect(action.getAttribute("aria-disabled")).toBe("true");
      expect(action.getAttribute("aria-describedby")).toBe(band.id);
      expect((action as HTMLButtonElement).disabled).toBe(false);
    }
    expect(actions[0]!.className).toBe(actions[1]!.className);
    expect(actions[0]!.className).toContain("border-border-subtle");
    expect(actions[0]!.className).not.toContain("glass");
  });
});

describe("the position chart reads against the position", () => {
  const points = (from: number, to: number): PricePoint[] => Array.from({ length: 30 }, (_, i) => ({ t: 1_000_000 + i * 60_000, p: from + ((to - from) * i) / 29 }));

  it("draws gridlines, the entry dashed and a grey liquidation line in Caution", () => {
    const { container } = render(
      <PriceChart
        points={points(0.234, 0.2214)}
        now={1_000_000 + 29 * 60_000}
        label="DOGE-USD price"
        references={{ entry: exact("0.2340"), liquidation: exact("0.2118"), mark: exact("0.2214"), direction: "long", danger: false }}
      />,
    );
    expect(screen.getAllByText(/^\$0\.2[0-9]{3}$/).map((n) => n.textContent)).toEqual(["$0.2150", "$0.2200", "$0.2250", "$0.2300", "$0.2350"]);
    expect(screen.getByText("Entry $0.2340")).toBeTruthy();
    expect((screen.getByText("Liquidation $0.2118") as HTMLElement).style.color).toBe("var(--color-text-secondary)");
    expect(container.querySelector("line[stroke-dasharray='4 4']")).not.toBeNull();
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Entry $0.2340. Liquidation $0.2118, 4.3% below the mark.");
  });

  it("colours the liquidation line only in Danger", () => {
    render(
      <PriceChart
        points={points(0.234, 0.215)}
        now={1_000_000 + 29 * 60_000}
        label="DOGE-USD price"
        references={{ entry: exact("0.2340"), liquidation: exact("0.2118"), mark: exact("0.2150"), direction: "long", danger: true }}
      />,
    );
    expect((screen.getByText("Liquidation $0.2118") as HTMLElement).style.color).toBe("var(--color-risk-danger)");
  });

  it("keeps the scale labels in a gutter clear of the series and lines, and the mark whole inside the plot", () => {
    const { container } = render(
      <PriceChart
        points={points(0.2205, 0.215)}
        now={1_000_000 + 29 * 60_000}
        label="DOGE-USD price"
        references={{ entry: exact("0.2340"), liquidation: exact("0.2118"), mark: exact("0.2150"), direction: "long", danger: true }}
      />,
    );
    const plot = container.querySelector("svg")!.parentElement as HTMLElement;
    expect(plot.style.marginRight).toBe("60px");
    const label = screen.getByText("$0.2200");
    expect(plot.contains(label)).toBe(false);
    expect(label.className).toContain("right-0");
    expect(container.querySelector("circle")).toBeNull();
    const mark = plot.querySelector("span.rounded-full") as HTMLElement;
    expect(mark.style.left).toMatch(/^clamp\(0px, .*100% - 6px\)?\)$/);
    expect(mark.style.top).toMatch(/^clamp\(0px, .*100% - 6px\)?\)$/);
  });

  it("widens the gutter for prices with six decimals", () => {
    const { container } = render(
      <PriceChart
        points={points(0.0471, 0.04742)}
        now={1_000_000 + 29 * 60_000}
        label="DOGE-USD price"
        references={{ entry: exact("0.047877"), liquidation: exact("0.045357"), mark: exact("0.04742"), direction: "long", danger: false }}
      />,
    );
    expect((container.querySelector("svg")!.parentElement as HTMLElement).style.marginRight).toBe("78px");
  });

  it("keeps a far liquidation off the plot as an edge label", () => {
    render(
      <PriceChart
        points={points(182.4, 187.01)}
        now={1_000_000 + 29 * 60_000}
        label="SOL-USD price"
        references={{ entry: exact("182.40"), liquidation: exact("146.832"), mark: exact("187.01"), direction: "long", danger: false }}
      />,
    );
    expect(screen.getByText("Liquidation $146.84 · 21.4% below")).toBeTruthy();
  });
});

describe("the ticket title carries the price", () => {
  it("shows SOL and $187.01 in the toolbar, not above the amount", () => {
    renderRoot();
    tap("Trade");
    fireEvent.click(within(screen.getByRole("dialog", { name: /Trade/i })).getAllByRole("button", { name: /^SOL/ })[0]!);
    wait(600);
    const header = document.querySelector("header") as HTMLElement;
    expect(within(header).getByText("SOL")).toBeTruthy();
    expect(within(header).getByText("$187.01")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Amount" })).queryByText("$187.01")).toBeNull();
  });
});

describe("the room coming back", () => {
  it("shows the before and after figures, each in its own state width", () => {
    vi.useFakeTimers();
    render(
      <AddMarginSheet open snapshot={snapshot(position("demo-doge-long"), exact("0.2214"), DEMO_RULES)} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Reach Safe $50" }));
    fireEvent.click(screen.getByRole("button", { name: "Add $50" }));
    act(() => vi.advanceTimersByTime(1100));
    act(() => vi.advanceTimersByTime(50));
    const figures = [...document.querySelectorAll<HTMLElement>("[data-room-back] [data-meter-state]")];
    expect(figures.map((f) => f.textContent)).toEqual(["4.3%", "6.9%"]);
    expect(figures.map((f) => f.style.fontVariationSettings)).toEqual(['"wdth" 106, "wght" 520', '"wdth" 125, "wght" 400']);
    expect(figures[0]!.className).toContain("text-text-secondary");
  });

  it("with Reduce Motion, has the final width and no form on the first frame of the result", () => {
    vi.useFakeTimers();
    render(
      <AddMarginSheet open snapshot={snapshot(position("demo-doge-long"), exact("0.2214"), DEMO_RULES)} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Reach Safe $50" }));
    fireEvent.click(screen.getByRole("button", { name: "Add $50" }));
    act(() => vi.advanceTimersByTime(1000));
    const after = document.querySelectorAll<HTMLElement>("[data-room-back] [data-meter-state]")[1];
    expect(after?.style.fontVariationSettings).toBe('"wdth" 125, "wght" 400');
    expect(document.querySelector(".demo-form-out")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });
});

describe("from the Add margin form to its result, with motion", () => {
  /** Adds $50 to DOGE with Reduce Motion off, and stops on the frame the result begins. */
  function added(onClose = () => {}) {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.useFakeTimers();
    const sheet = (
      <AddMarginSheet open snapshot={snapshot(position("demo-doge-long"), exact("0.2214"), DEMO_RULES)} available={DEMO_AVAILABLE} rules={DEMO_RULES} answer="done" onAnswered={() => {}} onAdded={() => {}} onClose={onClose} />
    );
    render(sheet);
    fireEvent.click(screen.getByRole("button", { name: "Reach Safe $50" }));
    const before = document.querySelector(".demo-sheet");
    fireEvent.click(screen.getByRole("button", { name: "Add $50" }));
    wait(1000);
    return { before };
  }

  afterEach(() => vi.unstubAllGlobals());

  it("keeps one sheet: the form fades as it stood for 160 ms, out of reach, and the result is announced at once", () => {
    const { before } = added();
    expect(document.querySelectorAll(".demo-sheet")).toHaveLength(1);
    expect(document.querySelector(".demo-sheet")).toBe(before);
    const form = document.querySelector<HTMLElement>(".demo-form-out");
    expect(form?.hasAttribute("inert")).toBe(true);
    expect(form?.textContent).toContain("Adding $50…");
    expect(form?.textContent).toContain("$1,950.14 available");
    expect(document.querySelectorAll("#add-margin-title")).toHaveLength(1);
    expect(document.querySelector("[role=status] h2")?.id).toBe("add-margin-title");
    wait(159);
    expect(document.querySelector(".demo-form-out")).not.toBeNull();
    wait(1);
    expect(document.querySelector(".demo-form-out")).toBeNull();
    expect(document.querySelector(".demo-sheet")).toBe(before);
  });

  it("holds the before width until 620 ms, with the final width reserved, then steps once", () => {
    added();
    const figure = document.querySelectorAll<HTMLElement>("[data-room-back] [data-meter-state]")[1];
    expect(figure?.className).toContain("demo-figure-step");
    expect(figure?.style.getPropertyValue("--axes-before")).toBe('"wdth" 106, "wght" 520');
    expect(figure?.style.fontVariationSettings).toBe('"wdth" 125, "wght" 400');
    const reserve = document.querySelector<HTMLElement>(".demo-reserve");
    expect(reserve?.dataset.reserve).toBe("6.9%");
    expect(reserve?.style.getPropertyValue("--reserve-axes")).toBe('"wdth" 125, "wght" 400');
  });

  it("draws every part for as long as the sheet waits for it", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const rule = (name: string) => new RegExp(`\\n\\.${name} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    expect(rule("demo-form-out")).toContain(` ${RESULT_MS.formOut}ms `);
    expect(rule("demo-result-in")).toContain(` ${RESULT_MS.resultIn}ms ease-out ${RESULT_MS.formOut}ms both`);
    expect(rule("demo-sheet-resize")).toContain(`height ${RESULT_MS.sheet}ms cubic-bezier(0.32, 0.72, 0, 1)`);
    expect(rule("demo-figure-step")).toContain(` ${RESULT_MS.step}ms cubic-bezier(0.165, 0.84, 0.44, 1) ${RESULT_MS.sheet + RESULT_MS.hold}ms both`);
  });

  it("takes Done from the first frame", () => {
    const onClose = vi.fn();
    added(onClose);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("the context panel", () => {
  it("reads the riskiest position at 64 in its state width, what the width says, and the demo line", () => {
    const snapshots = DEMO_POSITIONS.map((p) => snapshot(p, exact({ "SOL-USD": "187.01", "ETH-USD": "3790.12", "DOGE-USD": "0.2150" }[p.marketSymbol] ?? "1"), DEMO_RULES));
    render(<ContextPanel reading={contextReading(snapshots)} />);
    expect(screen.getByText("DOGE long")).toBeTruthy();
    const figure = document.querySelector<HTMLElement>("[data-meter-state]");
    expect(figure?.textContent).toBe("1.5%");
    expect(figure?.style.fontVariationSettings).toBe('"wdth" 88, "wght" 680');
    expect(figure?.className).toContain("text-[64px]");
    expect(screen.getAllByText("Danger")).toHaveLength(2);
    expect(screen.getByText("The figure narrows as liquidation gets closer.")).toBeTruthy();
    expect(screen.getByText("Demo data. Prices follow a scripted walk. No real orders or funds.")).toBeTruthy();
    expect(document.querySelector("button, a, input")).toBeNull();
  });

  it("draws the short label of Caution, and says it in full", () => {
    const snapshots = DEMO_POSITIONS.map((p) => snapshot(p, exact({ "SOL-USD": "187.01", "ETH-USD": "3790.12", "DOGE-USD": "0.2214" }[p.marketSymbol] ?? "1"), DEMO_RULES));
    render(<ContextPanel reading={contextReading(snapshots)} />);
    expect(screen.getByText("Caution · under 5%").getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("Caution · under 5% to liquidation").className).toBe("sr-only");
  });

  it("says when there is no open position", () => {
    render(<ContextPanel reading={contextReading([])} />);
    expect(screen.getByText("No open positions.")).toBeTruthy();
  });
});
