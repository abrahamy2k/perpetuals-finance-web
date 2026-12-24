// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { exact } from "@/core/decimal";
import { contextReading } from "@/core/contextPanel";
import { distanceLine, liquidationText, marginAddedResult } from "@/core/copy";
import { savedMarkets } from "@/core/live";
import { snapshot } from "@/core/position";
import type { Position } from "@/core/types";
import { CloseSheet } from "./CloseSheet";
import type { RiskAssessment } from "@/core/risk";
import { DistanceCard } from "./DistanceMeter";
import { button, endVisit, keys, openTicket, setUpVisit, tap, visit, wait } from "./testkit";

/** One reading of the distance to liquidation, the same words in every place that shows it. */

const SAFE: RiskAssessment = { state: "safe", reason: undefined, byBuffer: "safe", byDistance: "safe" };
const overLost: RiskAssessment = { state: "danger", reason: "bufferUnder20", byBuffer: "danger", byDistance: "safe" };

function card(props: Partial<Parameters<typeof DistanceCard>[0]>) {
  render(<DistanceCard distance={exact("0.195")} liquidation={exact("150.55")} direction="long" assessment={SAFE} {...props} />);
  const reading = document.querySelector<HTMLElement>("[data-distance-reading]");
  return { said: reading?.querySelector(".sr-only")?.textContent, shown: reading?.querySelector("[aria-hidden]")?.textContent };
}

const dialogs = HTMLDialogElement.prototype;
beforeAll(() => {
  dialogs.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
});

describe("a reading of the distance", () => {
  afterEach(cleanup);

  it("shows the figure, what it is and the price it is measured to, and says them as one sentence", () => {
    expect(card({})).toEqual({ shown: "19.5%to liquidationat $150.55\u00a0", said: "19.5% to liquidation. Liquidation price $150.55. No warning." });
  });

  it("puts the day's move where a warning would stand, and never calls a state safe", () => {
    expect(card({ dayMove: "SOL down 4.80% in 24h" }).shown).toBe("19.5%to liquidationat $150.55SOL down 4.80% in 24h");
  });

  it("keeps the liquidation line at the left for a short too: it measures distance, not price", () => {
    card({ direction: "short", liquidation: exact("223.47") });
    expect(document.querySelector<HTMLElement>("[data-meter='marker']")?.style.left).toContain("97.5%");
  });

  it("gives the loss as the reason when Danger comes from the margin and not from the distance", () => {
    expect(card({ assessment: overLost, distance: exact("0.08") })).toEqual({
      shown: "8.0%to liquidationat $150.55Danger · over 80% lost",
      said: "8.0% to liquidation. Liquidation price $150.55. Danger, over 80% lost.",
    });
  });

  it("has no price at 1X, where a long can only be liquidated at zero", () => {
    expect(card({ distance: exact("1"), liquidation: exact("0") })).toEqual({
      shown: "100%to liquidation\u00a0",
      said: "100% to liquidation. No liquidation price. No warning.",
    });
    expect(distanceLine(exact("1"), exact("0"), "long")).toBe("100% to liquidation");
    expect(liquidationText(exact("0"), "long")).toBe("None");
    // Near it, one decimal as everywhere.
    expect(distanceLine(exact("0.995"), exact("18.96"), "long")).toBe("99.5% to liquidation at $18.96");
  });
});

describe("a long with no liquidation price, elsewhere", () => {
  afterEach(cleanup);
  const position: Position = { id: "a", marketSymbol: "SOL-USD", direction: "long", leverage: 1, margin: exact("70"), size: exact("70"), entryPrice: exact("57.33"), autoClose: {} };
  const rules = savedMarkets().find((market) => market.symbol === "SOL-USD")!.rules;
  const reading = snapshot(position, exact("57.40"), rules);

  it("says 100% in its row and in the side panel, and None where a price would go", () => {
    expect(reading.liquidationPrice.toString()).toBe("0");
    expect(contextReading([reading])).toMatchObject({ figure: "100%" });
    expect(marginAddedResult(exact("50"), reading).headline).toBe("$50.00 added. No liquidation price now.");
    render(<CloseSheet open snapshot={reading} base="SOL" rules={rules} answer="done" onAnswered={() => {}} onClosed={() => {}} onClose={() => {}} />);
    expect(screen.getByText("Liquidation price").nextElementSibling?.textContent).toBe("None");
    expect(document.body.textContent).not.toMatch(/\$0\.00\b|100\.0%/);
  });
});

describe("in the demo", () => {
  beforeEach(setUpVisit);
  afterEach(endVisit);

  it("changes no word on the sheet once the order is sent", () => {
    visit();
    openTicket("ETH");
    keys("70");
    tap("Review");
    const words = () => document.querySelector("dialog[open] section")?.textContent?.replace(/Open(ing)? long.*$/, "");
    const before = words();
    fireEvent.click(button(/^Open long/));
    wait(500);
    expect(words()).toBe(before);
    // Its own position counts from here on: the sheet that is leaving does not call it a second one.
    wait(1000);
    expect(screen.getByText("Long ETH opened")).toBeTruthy();
    expect(document.body.textContent).not.toContain("This opens a second ETH long.");
  });
});
