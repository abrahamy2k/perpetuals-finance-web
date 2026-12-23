// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bannerText, button, endVisit, keys, openDialog, openTicket, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** From the tap a write belongs to the account: its sheet waits for the answer, and nothing that is sent is lost. */

beforeEach(setUpVisit);
afterEach(endVisit);

const ADDRESS = "0x8f3C2b7E41d09A6c5B1e2F7D3a4C9e0B5d6aA91e";
const available = () => {
  tap("Home");
  return screen.getByText(/ available$/).textContent;
};

/** The X, Escape once and twice (the browser closes the dialog by itself the second time), and the backdrop. */
function tryToLeave() {
  const dialog = openDialog();
  if (!dialog) throw new Error("No sheet is open");
  const close = sheet().queryByRole("button", { name: /^(Close|Cancel)$/ });
  if (close) fireEvent.click(close);
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  (dialog as HTMLDialogElement).close();
  fireEvent.click(dialog.firstElementChild as HTMLElement);
  wait(100);
}

const writes = [
  {
    name: "an opening",
    start: () => {
      openTicket("SOL");
      keys("70");
      tap("Review");
      tap(/^Open long · \$70/);
    },
    sending: "Opening long…",
    done: () => {
      expect(sheet().getByText("Long SOL opened")).toBeTruthy();
      tap("Done");
      wait(600);
      expect(screen.getByText(/^4 open/)).toBeTruthy();
    },
  },
  {
    name: "a close",
    start: () => {
      tap("Positions");
      tap(/SOL-USD/);
      tap("Close");
      tap("Close 50%");
    },
    sending: "Closing…",
    done: () => expect(bannerText()).toMatch(/^Closed 50%\. \$39\.\d\d back to available\.$/),
  },
  {
    name: "added margin",
    start: () => {
      tap("Positions");
      tap(/DOGE-USD/);
      tap("Add margin");
      keys("50");
      tap("Add $50");
    },
    sending: "Adding $50…",
    done: () => {
      expect(sheet().getByText(/^\$50\.00 added/)).toBeTruthy();
      tap("Done");
      wait(400);
      tap("Back");
      expect(available()).toBe("$1,900.14 available");
    },
  },
  {
    name: "a send",
    start: () => {
      tap("Send");
      keys("250");
      tap("Continue");
      fireEvent.change(sheet().getByRole("textbox"), { target: { value: ADDRESS } });
      tap("Continue");
      tap("Send $250");
    },
    sending: "Sending…",
    done: () => {
      tap("Done");
      wait(400);
      expect(available()).toBe("$1,699.14 available");
    },
  },
  {
    name: "added funds",
    start: () => {
      tap("Add funds");
      tap("$500");
      tap("Add $500");
    },
    sending: "Adding $500…",
    done: () => expect(available()).toBe("$2,450.14 available"),
  },
] as const;

describe("while it is being sent", () => {
  it.each(writes)("$name keeps its sheet until the answer, and is done once", ({ start, sending, done }) => {
    visit();
    start();
    expect(button(sending)).toBeTruthy();
    tryToLeave();
    expect(button(sending)).toBeTruthy();
    wait(1300);
    done();
  });

  it("the sheet can be left again when no answer came: the order is Pending, and its outcome is told", () => {
    visit({ orderAnswer: "unknown" });
    openTicket("SOL");
    keys("70");
    tap("Review");
    tap(/^Open long · \$70/);
    wait(1300);
    tap("Close");
    wait(400);
    expect(openDialog()).toBeNull();
    tap("Back");
    wait(8000);
    expect(bannerText()).toBe("SOL long opened after a delay.");
  });
});

describe("the answer", () => {
  it("puts the position in the account at once: what happens behind the result is not missed", () => {
    // The price goes past the new position's liquidation while its result is still on screen.
    visit({ move: { symbol: "SOL-USD", price: "150.00", afterMs: 8000 } });
    openTicket("SOL");
    keys("70");
    tap("Review");
    tap(/^Open long · \$70/);
    wait(1300);
    expect(sheet().getByText("Long SOL opened")).toBeTruthy();
    wait(8000);
    // That screen turns into the ending, and says it once: nothing is told over it or after it.
    expect(sheet().getByRole("heading", { name: "SOL long liquidated" })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("SOL long liquidated");
    expect(sheet().queryByText(/Safe|View position/)).toBeNull();
    tap("Done");
    wait(600);
    // The one that was already open is another's: its stop loss is told as any other.
    expect(bannerText()).toMatch(/^SOL stop loss filled at \$173\.28\./);
    expect(screen.getByText(/^3 open|^2 open/)).toBeTruthy();
  });

  it("rests a limit at once too: the price can reach it behind the result", () => {
    visit({ move: { symbol: "SOL-USD", price: "179.90", afterMs: 8000 } });
    openTicket("SOL");
    tap("Limit");
    keys("180");
    tap("Margin $0, type with the keypad");
    keys("70");
    tap("Review");
    tap(/^Place limit long/);
    wait(1300);
    expect(sheet().getByRole("heading", { name: /placed$/ })).toBeTruthy();
    wait(8000);
    tap("Done");
    wait(400);
    expect(bannerText()).toBe("SOL limit long filled at $180.00.");
  });
});

describe("an answer that comes late, with the sheet still open", () => {
  it.each([
    [1, "closeAnswer", /^Closed 50% after a delay\. \$39\.\d\d back to available\.$/],
    [2, "marginAnswer", "$50.00 added after a delay."],
    [3, "sendOutcome", "$250.00 sent after a delay."],
    [4, "addFundsOutcome", "$500.00 added after a delay."],
  ] as const)("closes the sheet that waited, and the banner tells it (%s, %s)", (index, answer, told) => {
    visit({ [answer]: "unknown" });
    writes[index].start();
    wait(1300);
    expect(openDialog()).not.toBeNull();
    wait(9000);
    expect(openDialog()).toBeNull();
    expect(bannerText()).toMatch(told);
  });

  it("leaves another sheet alone", () => {
    visit({ closeAnswer: "unknown" });
    writes[1].start();
    wait(1300);
    tap("Cancel");
    wait(400);
    tap("Back");
    tap("Trade");
    wait(9000);
    expect(sheet().getByRole("searchbox")).toBeTruthy();
  });
});

describe("prices delayed", () => {
  it("do not stop a send: it needs none", () => {
    visit({ feed: "error" });
    writes[3].start();
    expect(button("Sending…")).toBeTruthy();
    wait(1300);
    writes[3].done();
  });
});

describe("if its sheet goes all the same", () => {
  it("a position that ends under added margin gives it back, and says so", () => {
    visit({ move: { symbol: "DOGE-USD", price: "0.2100", afterMs: 3000 } });
    tap("Positions");
    tap(/DOGE-USD/);
    tap("Add margin");
    keys("50");
    wait(3000 - 50 - 6 * 100);
    tap("Add $50");
    wait(1300);
    expect(openDialog()).toBeNull();
    tap("Done");
    wait(9000);
    expect(bannerText()).toBe("Margin not added. Your DOGE long ended first. $50.00 back to available.");
  });
});
