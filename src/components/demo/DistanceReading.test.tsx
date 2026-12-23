// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exact } from "@/core/decimal";
import { distanceLine, liquidationText } from "@/core/copy";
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

describe("a reading of the distance", () => {
  afterEach(cleanup);

  it("shows the figure, what it is, the price it is measured to and the state, and says them as one sentence", () => {
    expect(card({})).toEqual({ shown: "19.5%to liquidationat $150.55Safe", said: "19.5% to liquidation. Liquidation price $150.55. Safe." });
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
      shown: "100%to liquidationSafe",
      said: "100% to liquidation. No liquidation price. Safe.",
    });
    expect(distanceLine(exact("1"), exact("0"), "long")).toBe("100% to liquidation");
    expect(liquidationText(exact("0"), "long")).toBe("None");
    // Near it, one decimal as everywhere.
    expect(distanceLine(exact("0.995"), exact("18.96"), "long")).toBe("99.5% to liquidation at $18.96");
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
