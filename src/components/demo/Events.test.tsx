// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bannerText, button, endVisit, restLimit, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** What happens without the person asking just now: every one is told, wherever they are, and none hides another. */

beforeEach(setUpVisit);
afterEach(endVisit);

const ADDRESS = "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e";
const FEE_UNPAID = "SOL limit long cancelled. Not enough available for its $0.18 fee. $70.00 back to available.";

/** Leaves `available` as it is asked: sends the rest, and its fee. */
function sendOf(amount: string) {
  tap("Send");
  for (const key of amount) tap(key === "." ? "Decimal point" : key);
  tap("Continue");
  fireEvent.change(sheet().getByRole("textbox"), { target: { value: ADDRESS } });
  tap("Continue");
  tap(/^Send \$/);
  wait(1300);
  tap("Done");
  wait(400);
}

describe("a limit that fills", () => {
  it("is told on Home, and a tap opens the position it became; Back returns to Home", () => {
    visit({ move: { symbol: "SOL-USD", price: "179.90", afterMs: 20_000 } });
    restLimit("SOL", "180");
    tap("Home");
    expect(bannerText()).toBeUndefined();
    wait(20_000);
    expect(bannerText()).toBe("SOL limit long filled at $180.00.");
    // It waits for the person.
    wait(10_000);
    expect(bannerText()).toBe("SOL limit long filled at $180.00.");
    tap("View position");
    wait(400);
    expect(screen.getAllByText("$180.00").length).toBeGreaterThan(0);
    expect(bannerText()).toBeUndefined();
    tap("Back");
    expect(button("Hide balance")).toBeTruthy();
  });

  it("is told on another market's screen, and Back from its position returns there", () => {
    visit({ move: { symbol: "SOL-USD", price: "179.90", afterMs: 20_000 } });
    restLimit("SOL", "180");
    tap("Markets");
    tap(/^BTC/);
    wait(20_000);
    expect(bannerText()).toBe("SOL limit long filled at $180.00.");
    tap("View position");
    wait(400);
    tap("Back");
    expect(screen.getByRole("heading", { name: /BTC/ })).toBeTruthy();
  });
});

describe("two limits at one price, with money for one fee", () => {
  it("the first cannot pay its fee and is cancelled, its margin pays the second's: both are told, in that order", () => {
    visit({ move: { symbol: "SOL-USD", price: "180.00", afterMs: 60_000 } });
    restLimit("SOL", "180");
    restLimit("SOL", "180");
    tap("Home");
    sendOf("1809.04");
    expect(screen.getByText("$0.10 available")).toBeTruthy();
    wait(60_000);
    expect(bannerText()).toBe(FEE_UNPAID);
    tap("Dismiss");
    wait(200);
    expect(bannerText()).toBe("SOL limit long filled at $180.00.");
    tap("Dismiss");
    wait(200);
    expect(bannerText()).toBeUndefined();
    expect(screen.getByText("$69.92 available")).toBeTruthy();
    tap("Wallet");
    const rows = screen.getAllByRole("listitem").map((row) => row.textContent ?? "");
    expect(rows.filter((row) => /^Limit long (cancelled|filled)/.test(row)).map((row) => /^Limit long [a-z]+/.exec(row)?.[0])).toEqual(["Limit long filled", "Limit long cancelled"]);
    tap("Positions");
    expect(screen.queryByText(/^Orders/)).toBeNull();
    expect(screen.getByText(/^4 open/)).toBeTruthy();
  });
});
