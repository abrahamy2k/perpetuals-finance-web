// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, endVisit, keys, openDialog, openTicket, restLimit, setUpVisit, sheet, tap, visit, wait } from "./testkit";

/** Back, ours and the browser's, and where the focus is after each change of screen. */

beforeEach(() => {
  setUpVisit();
  window.history.replaceState(null, "");
});
afterEach(endVisit);

async function browserBack() {
  await act(async () => {
    window.history.back();
    await vi.advanceTimersByTimeAsync(20);
  });
  for (let i = 0; i < 5; i += 1) await act(() => vi.advanceTimersByTimeAsync(100));
}
const depth = () => (window.history.state as { demoDepth?: number } | null)?.demoDepth ?? 0;
const title = () => document.querySelector(".demo-screen h1")?.textContent;

describe("our Back", () => {
  it("from a ticket returns to the market it came from, and from there to Markets", () => {
    visit();
    tap("Markets");
    tap(/^SOL/);
    tap("Long");
    keys("70");
    tap("Back");
    expect([title(), button("Short").textContent]).toEqual(["SOL", "Short"]);
    tap("Back");
    expect(title()).toBe("Markets");
  });

  it("from the Trade picker returns to the screen that was showing", () => {
    visit();
    for (const [tab, name] of [
      ["Positions", "Positions"],
      ["Wallet", "Wallet"],
      ["Home", "Home"],
    ] as const) {
      tap(tab);
      openTicket("SOL");
      tap("Back");
      expect(title()).toBe(name);
    }
  });
});

describe("the browser's Back", () => {
  it("goes screen by screen to Home, by the same rule", async () => {
    visit();
    tap("Markets");
    tap(/^SOL/);
    tap("Long");
    wait(100);
    expect(depth()).toBe(3);
    await browserBack();
    expect(title()).toBe("SOL");
    expect(button("Short")).toBeTruthy();
    await browserBack();
    expect(title()).toBe("Markets");
    await browserBack();
    expect(title()).toBe("Home");
    expect(depth()).toBe(0);
  });

  it("closes the sheet in front first, and keeps what was typed under it", async () => {
    visit();
    openTicket("SOL");
    keys("70");
    tap("Review");
    wait(100);
    expect(depth()).toBe(2);
    await browserBack();
    expect(openDialog()).toBeNull();
    expect(button("Margin $70")).toBeTruthy();
    expect(depth()).toBe(1);
  });

  it("waits while something is being sent, and works again after the answer", async () => {
    visit();
    openTicket("SOL");
    keys("70");
    tap("Review");
    fireEvent.click(button(/^Open long · \$70/));
    wait(100);
    await browserBack();
    expect(sheet().getByRole("button", { name: "Opening long…" })).toBeTruthy();
    wait(1300);
    expect(sheet().getByText("Long SOL opened")).toBeTruthy();
    expect(depth()).toBe(2);
    // On the result it is Done: never a ticket ready to send the same order.
    await browserBack();
    wait(600);
    expect(title()).toBe("Positions");
    expect(openDialog()).toBeNull();
  });

  it("has entries in hand while something is being sent from Home, and puts none back until the answer", async () => {
    visit();
    tap("Send");
    keys("40");
    tap("Continue");
    fireEvent.change(sheet().getByRole("textbox"), { target: { value: `0x${"a1".repeat(20)}` } });
    tap("Continue");
    wait(100);
    expect(depth()).toBe(1);
    const push = vi.spyOn(window.history, "pushState");
    fireEvent.click(button(/^Send \$40/));
    wait(60);
    expect([depth(), push.mock.calls.length]).toEqual([7, 6]);
    for (const left of [6, 5, 4, 3]) {
      await act(async () => {
        window.history.back();
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(depth()).toBe(left);
      expect(sheet().getByText(/Sending/)).toBeTruthy();
    }
    expect(push).toHaveBeenCalledTimes(6);
    for (let i = 0; i < 30; i += 1) await act(() => vi.advanceTimersByTimeAsync(100));
    expect(sheet().getByRole("button", { name: "Done" })).toBeTruthy();
    expect(depth()).toBe(1);
    push.mockRestore();
  });

  it("gives back the entries it did not use", async () => {
    visit();
    openTicket("SOL");
    keys("70");
    tap("Review");
    fireEvent.click(button(/^Open long · \$70/));
    wait(100);
    expect(depth()).toBe(8);
    for (let i = 0; i < 20; i += 1) await act(() => vi.advanceTimersByTimeAsync(100));
    expect(sheet().getByText("Long SOL opened")).toBeTruthy();
    expect(depth()).toBe(2);
  });

  it("goes several screens at once, as a long press on Back does", async () => {
    visit();
    tap("Markets");
    tap(/^SOL/);
    tap("Long");
    wait(100);
    await act(async () => {
      window.history.go(-2);
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(title()).toBe("Markets");
    expect(depth()).toBe(1);
  });

  it("does nothing inside the frame of another page", () => {
    const top = vi.spyOn(window, "top", "get").mockReturnValue({} as Window);
    visit();
    tap("Markets");
    tap(/^SOL/);
    wait(100);
    expect(depth()).toBe(0);
    top.mockRestore();
  });
});

describe("Escape on a result", () => {
  it("is Done, for a position and for a limit", () => {
    visit();
    openTicket("SOL");
    keys("70");
    tap("Review");
    tap(/^Open long · \$70/);
    wait(1300);
    fireEvent(openDialog()!, new Event("cancel", { cancelable: true }));
    wait(600);
    expect(title()).toBe("Positions");
    restLimit("SOL", "50");
    expect(title()).toBe("Positions");
  });
});

describe("the focus", () => {
  it("is on the new title after every change of screen, also from a sheet", () => {
    visit();
    const focused = () => [document.activeElement?.tagName, document.activeElement?.textContent];
    tap("Markets");
    expect(focused()).toEqual(["H1", "Markets"]);
    tap(/^SOL/);
    expect(focused()).toEqual(["H1", "SOL"]);
    tap("Back");
    expect(focused()).toEqual(["H1", "Markets"]);
    openTicket("BTC");
    expect(focused()).toEqual(["H1", "BTC"]);
    keys("70");
    tap("Review");
    tap(/^Open long/);
    wait(1300);
    tap("Done");
    wait(600);
    expect(focused()).toEqual(["H1", "Positions"]);
    expect(screen.getByText(/^4 open/)).toBeTruthy();
  });

  it("is on the title when what had it is gone: after a full close, and when a position ends under its sheet", () => {
    visit({ move: { symbol: "DOGE-USD", price: "0.2100", afterMs: 9000 } });
    tap("Positions");
    tap(/SOL-USD/);
    const opener = button("Close");
    opener.focus();
    fireEvent.click(opener);
    wait(100);
    tap("100%");
    const close = button("Close 100%");
    close.focus();
    fireEvent.click(close);
    wait(2500);
    expect(openDialog()).toBeNull();
    expect(document.activeElement?.tagName).toBe("H1");
    expect(document.activeElement?.textContent).toBe("Long SOL closed");
    tap("Done");
    tap(/DOGE-USD/);
    const add = button("Add margin");
    add.focus();
    fireEvent.click(add);
    wait(100);
    button("Close").focus();
    wait(8000);
    expect(openDialog()).toBeNull();
    expect(document.activeElement?.textContent).toBe("DOGE long liquidated");
  });
});
