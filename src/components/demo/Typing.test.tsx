// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { button, endVisit, openTicket, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** Amounts by a real keyboard: digits, both marks and a paste, from the first frame and with nothing clicked. */

beforeEach(setUpVisit);
afterEach(endVisit);

const type = (text: string, on: Element = document.body) => {
  for (const key of text) fireEvent.keyDown(on, { key });
};
const paste = (text: string, on: Element = document.body) => fireEvent.paste(on, { clipboardData: { getData: () => text } });

describe("an amount typed with nothing clicked", () => {
  it("goes to the ticket", () => {
    visit();
    openTicket("SOL");
    type("70");
    expect(button("Margin $70")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Backspace" });
    expect(button("Margin $7")).toBeTruthy();
  });

  it("goes to Close, Add margin and Send, and not to the screen behind them", () => {
    visit();
    tap("Positions");
    tap(/DOGE-USD/);
    tap("Close");
    for (let i = 0; i < 8; i += 1) fireEvent.keyDown(document.body, { key: "Backspace" });
    type("500");
    expect(button("Close 25%")).toBeTruthy();
    tap("Cancel");
    wait(400);
    tap("Add margin");
    type("25");
    expect(button("Add $25")).toBeTruthy();
    tap("Close");
    wait(400);
    tap("Back");
    tap("Home");
    tap("Send");
    type("40");
    expect(sheet().getByLabelText("Amount $40")).toBeTruthy();
  });

  it("leaves the keys to a field that has the focus, and to a sheet that has no amount", () => {
    visit();
    openTicket("SOL");
    type("70");
    tap(/^Leverage 5X/);
    type("9");
    wait(100);
    fireEvent.click(sheet().getByRole("button", { name: "Done" }));
    wait(400);
    expect(button("Margin $70")).toBeTruthy();
    tap("Back");
    tap("Send");
    type("40");
    tap("Continue");
    type("12", sheet().getByRole("textbox"));
    expect(sheet().getByText(/^\$40\.00/)).toBeTruthy();
  });
});

describe("the comma", () => {
  it("is a decimal point until a third digit follows it, and then it was a thousands mark", () => {
    visit();
    openTicket("SOL");
    type("1,5");
    expect(button("Margin $1.5")).toBeTruthy();
    type("0");
    expect(button("Margin $1.50")).toBeTruthy();
    type("0");
    expect(button("Margin $1,500")).toBeTruthy();
    type(",25");
    expect(button("Margin $1,500.25")).toBeTruthy();
  });
});

describe("a paste", () => {
  it("reads an amount as it is written, and leaves the one there when it is not one", () => {
    visit();
    openTicket("SOL");
    paste("$1,200.50");
    expect(button("Margin $1,200.50")).toBeTruthy();
    paste("seventy");
    expect(button("Margin $1,200.50")).toBeTruthy();
    expect(screen.getByLabelText<HTMLElement>(/^Margin \$1,200\.50/)).toBeTruthy();
  });
});
