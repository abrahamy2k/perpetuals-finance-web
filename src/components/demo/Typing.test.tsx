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

describe("an amount that the sheet wrote", () => {
  const backspace = () => fireEvent.keyDown(document.body, { key: "Backspace" });

  it("is replaced by the first digit on Close, and edited by Delete", () => {
    visit();
    tap("Positions");
    tap(/SOL-USD/);
    tap("Close");
    expect(sheet().getByText("$175.00")).toBeTruthy();
    type("9");
    expect(sheet().getByText("$9")).toBeTruthy();
    type("5");
    expect(sheet().getByText("$95")).toBeTruthy();
    tap("25%");
    backspace();
    expect(sheet().getByText("$87.5")).toBeTruthy();
    type("4");
    expect(sheet().getByText("$87.54")).toBeTruthy();
    tap("50%");
    type(".");
    expect(sheet().getByText("$0.")).toBeTruthy();
  });

  it("is replaced after a chip of Add margin", () => {
    visit();
    tap("Positions");
    tap(/DOGE-USD/);
    tap("Add margin");
    const [chip] = sheet().getAllByRole("button", { name: /^Clear warning/ });
    fireEvent.click(chip as HTMLElement);
    wait(100);
    type("5");
    expect(button("Add $5")).toBeTruthy();
  });

  it("is replaced after Max on Send", () => {
    visit();
    tap("Send");
    tap(/^Max/);
    type("5");
    expect(sheet().getByLabelText("Amount $5")).toBeTruthy();
  });

  it("is replaced after the ticket turns margin into size", () => {
    visit();
    openTicket("SOL");
    type("70");
    tap(/Type size instead/);
    expect(button("Size $350")).toBeTruthy();
    backspace();
    expect(button("Size $35")).toBeTruthy();
    type("7");
    expect(button("Size $357")).toBeTruthy();
    tap(/Type margin instead/);
    type("9");
    expect(button("Margin $9")).toBeTruthy();
  });

  it("is replaced in Auto close, where the price that was set stands", () => {
    visit();
    tap("Positions");
    tap(/SOL-USD/);
    tap(/^(Edit|Set)$/);
    const price = sheet().getByLabelText<HTMLInputElement>("Take profit price");
    fireEvent.focus(price);
    const before = price.value;
    expect(before).not.toBe("");
    fireEvent.keyDown(price, { key: "9" });
    expect(price.value.replace("$", "")).toBe("9");
  });
});

describe("a limit price", () => {
  const priced = () => screen.getByLabelText<HTMLInputElement>("Limit price");
  it("takes the decimals its market is shown with, and no more", () => {
    visit();
    openTicket("SOL");
    tap("Limit");
    type("180.123");
    expect(priced().value).toBe("$180.12");
  });

  it("reads a comma as the decimal mark where a price has more than cents", () => {
    visit();
    openTicket("DOGE");
    tap("Limit");
    type("0,2154");
    expect(priced().value).toBe("$0.2154");
  });
});

describe("the backdrop", () => {
  it("does not close a sheet that has just opened", () => {
    visit();
    fireEvent.click(button("Send"));
    const backdrop = () => document.querySelector("dialog[open]")?.firstElementChild as HTMLElement;
    fireEvent.click(backdrop());
    wait(290);
    fireEvent.click(backdrop());
    expect(document.querySelector("dialog[open]:not([data-leaving])")).toBeTruthy();
    wait(20);
    fireEvent.click(backdrop());
    wait(300);
    expect(document.querySelector("dialog[open]")).toBeNull();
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
