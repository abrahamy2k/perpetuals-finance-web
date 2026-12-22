// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Decimal } from "@/core/decimal";
import { SeededGenerator } from "@/core/seededGenerator";
import { DemoRoot } from "./DemoRoot";
import { HoldButton } from "./HoldButton";

let reduce = false;
beforeEach(() => {
  reduce = false;
  vi.useFakeTimers();
  // No event is ever stamped zero.
  vi.advanceTimersByTime(1000);
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.matchMedia = (query: string) => ({ matches: reduce && query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, right: 300, top: 0, bottom: 50, width: 300, height: 50, x: 0, y: 0, toJSON: () => ({}) });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wait = (ms: number) => {
  act(() => vi.advanceTimersByTime(ms));
  // What the page does next, after it has drawn.
  act(() => vi.advanceTimersByTime(0));
};
/** An event stamped on the page's clock, as the browser does; `ago` ms late when the page was busy. */
function send(target: Element | Document, name: "pointerDown" | "pointerUp" | "pointerMove" | "pointerCancel" | "click" | "keyDown", init: object = {}, ago = 0) {
  const event = createEvent[name](target, { pointerId: 1, button: 0, clientX: 150, clientY: 25, ...init });
  Object.defineProperty(event, "timeStamp", { value: performance.now() - ago });
  fireEvent(target, event);
}
const button = () => screen.getByRole<HTMLButtonElement>("button", { name: /Hold|Confirm|Keep holding/ });
const down = () => send(button(), "pointerDown");
/** A lift, with the click the browser sends after it. */
const up = () => {
  send(button(), "pointerUp");
  send(button(), "click", { detail: 1 });
};
const tap = (ms = 80) => {
  down();
  wait(ms);
  up();
};
/** A key as the browser sends it: Enter clicks on the way down, unless the key press was refused. */
const enter = (repeat = false) => {
  const event = createEvent.keyDown(button(), { key: "Enter", repeat });
  Object.defineProperty(event, "timeStamp", { value: performance.now() });
  if (fireEvent(button(), event)) send(button(), "click", { detail: 0 });
};

describe("the hold button", () => {
  function setup(props: Partial<ComponentProps<typeof HoldButton>> = {}) {
    const onConfirm = vi.fn();
    const draw = (more: Partial<ComponentProps<typeof HoldButton>> = {}, key = "order") => (
      <>
        <HoldButton key={key} label="Hold to open long · $70" confirmLabel="Confirm: open long · $70" onConfirm={onConfirm} {...props} {...more} />
        <p>Elsewhere</p>
      </>
    );
    const view = render(draw());
    return { onConfirm, change: (more: Partial<ComponentProps<typeof HoldButton>>, key?: string) => view.rerender(draw(more, key)) };
  }

  it("sends once when it was held for 700 ms, and not before", () => {
    const { onConfirm } = setup();
    down();
    expect(button().dataset.hold).toBe("holding");
    wait(699);
    expect(onConfirm).not.toHaveBeenCalled();
    wait(5);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    up();
    wait(5000);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(button().textContent).toBe("Hold to open long · $70");
  });

  it("let go early, says so for 1.6 s and sends nothing", () => {
    const { onConfirm } = setup();
    tap(500);
    expect(button().textContent).toBe("Hold until it fills");
    expect(screen.getByRole("status").textContent).toBe("Not sent. Hold until it fills.");
    wait(1599);
    expect(button().textContent).toBe("Hold until it fills");
    wait(5);
    expect(button().textContent).toBe("Hold to open long · $70");
    wait(5000);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("does not send a lift that was made in time and heard late", () => {
    const { onConfirm } = setup();
    down();
    // The page was busy: the timer runs first, then the lift made 100 ms before.
    act(() => vi.advanceTimersByTime(700));
    expect(onConfirm).not.toHaveBeenCalled();
    send(button(), "pointerUp", {}, 100);
    wait(1000);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("takes two steps after a tap, and hears the second only once 700 ms have passed", () => {
    const { onConfirm } = setup();
    tap();
    expect(button().textContent).toBe("Confirm: open long · $70");
    expect(screen.getByRole("status").textContent).toBe("This position opens in Danger. Press again to confirm.");
    tap();
    wait(100);
    tap();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(button().textContent).toBe("Confirm: open long · $70");
    wait(60_000);
    tap();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does not hear an answer that began before the question listened", () => {
    const { onConfirm } = setup();
    tap();
    wait(650);
    tap(200);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("works the same from the keyboard and from assistive technology, and a key kept down answers nothing", () => {
    const { onConfirm } = setup();
    enter();
    for (let i = 0; i < 60; i += 1) {
      wait(33);
      enter(true);
    }
    expect(onConfirm).not.toHaveBeenCalled();
    enter();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    // A screen reader's or a switch's click comes alone.
    send(button(), "click", { detail: 0 });
    send(button(), "click", { detail: 0 });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    wait(700);
    send(button(), "click", { detail: 0 });
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("takes the question back on Escape, on a press elsewhere, and when the focus or the window goes", () => {
    const { onConfirm } = setup();
    for (const leave of [
      () => send(button(), "keyDown", { key: "Escape" }),
      () => send(screen.getByText("Elsewhere"), "pointerDown"),
      () => fireEvent.blur(button()),
      () => fireEvent.blur(window),
    ]) {
      tap();
      expect(button().textContent).toMatch(/^Confirm/);
      wait(800);
      leave();
      expect(button().textContent).toBe("Hold to open long · $70");
    }
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("lets go when the finger drifts more than 24 px outside, when the system takes it, and when the window goes", () => {
    const { onConfirm } = setup();
    down();
    send(button(), "pointerMove", { clientX: 150, clientY: 74 });
    expect(button().dataset.hold).toBe("holding");
    send(button(), "pointerMove", { clientX: 150, clientY: 75 });
    expect(button().dataset.hold).toBe("rest");
    for (const lose of [() => send(button(), "pointerCancel"), () => fireEvent.blur(window)]) {
      wait(2000);
      down();
      wait(600);
      lose();
      wait(2000);
    }
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("is ended by an order that can no longer be sent, or that is another one, and does not go on by itself", () => {
    const { onConfirm, change } = setup();
    for (const start of [down, tap]) {
      start();
      wait(400);
      change({ disabled: true });
      change({});
      wait(2000);
      expect(button().textContent).toBe("Hold to open long · $70");
      start();
      wait(400);
      change({}, "another order");
      wait(2000);
      expect(button().textContent).toBe("Hold to open long · $70");
      change({});
    }
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("says to keep holding with Reduce Motion, for the same time", () => {
    reduce = true;
    const { onConfirm } = setup();
    down();
    expect(button().textContent).toBe("Keep holding");
    wait(699);
    expect(onConfirm).not.toHaveBeenCalled();
    wait(5);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("never sends what was not held or confirmed, whatever is done to it", () => {
    const random = new SeededGenerator(2n);
    const below = (limit: number) => new Decimal(random.next().toString()).mod(limit).toNumber();
    let sends = 0;
    /** Since when the finger is down, and since when the question is on the button, as someone watching would say. */
    let held: number | undefined;
    let asked: number | undefined;
    let began: number | undefined;
    let finger: number | "gone" | undefined;
    const wrong: unknown[] = [];
    const trace: string[] = [];
    const onConfirm = vi.fn(() => {
      sends += 1;
      const now = performance.now();
      const byHold = held !== undefined && now - held >= 700;
      const byAnswer = asked !== undefined && began !== undefined && began - asked >= 700;
      if (!byHold && !byAnswer) wrong.push({ now, held, asked, began, trace: trace.slice(-6) });
    });
    const { change } = setup({ onConfirm });
    let order = 0;
    change({}, "0");
    const actions: (() => void)[] = [
      () => {
        began = performance.now();
        if (asked === undefined && held === undefined) held = began;
        finger = began;
        down();
      },
      () => {
        // A finger that came down on a button that is no longer there brings no click to the new one.
        if (finger === "gone") {
          finger = undefined;
          return;
        }
        // With no finger down before it, what comes is a click alone: a press of its own.
        began = finger ?? performance.now();
        finger = undefined;
        up();
        held = undefined;
      },
      () => {
        began = performance.now();
        enter();
      },
      () => enter(true),
      () => {
        began = performance.now();
        send(button(), "click", { detail: 0 });
      },
      () => {
        send(button(), "pointerCancel");
        finger = undefined;
        held = undefined;
      },
      () => {
        send(button(), "pointerMove", { clientX: 900 });
        held = undefined;
      },
      () => fireEvent.blur(button()),
      () => {
        fireEvent.blur(window);
        held = undefined;
      },
      () => send(screen.getByText("Elsewhere"), "pointerDown", { pointerId: 2 }),
      () => {
        change({ disabled: true }, String(order));
        held = undefined;
        change({ disabled: false }, String(order));
      },
      () => {
        order += 1;
        held = undefined;
        if (finger !== undefined) finger = "gone";
        change({}, String(order));
      },
    ];
    for (let i = 0; i < 4000; i += 1) {
      const which = below(actions.length);
      trace.push(`${which}@${performance.now()}`);
      actions[which]?.();
      const asking = button().textContent?.startsWith("Confirm") === true;
      if (!asking) asked = undefined;
      else asked ??= performance.now();
      wait(below(3) === 0 ? 720 + below(200) : below(250));
      if (button().dataset.hold !== "holding") held = undefined;
    }
    expect(wrong).toEqual([]);
    expect(sends).toBeGreaterThan(50);
  });
});

describe("on Review", () => {
  const press = (name: string | RegExp) => {
    const open = document.querySelector<HTMLElement>("dialog[open]");
    const found = (open ? within(open) : screen).getAllByRole("button", { name }).at(-1);
    if (!found) throw new Error(`No button ${String(name)}`);
    fireEvent.click(found);
  };
  /** BTC at its highest leverage opens in Danger; SOL at 5X in Safe. */
  function review(symbol: "BTC" | "SOL", props: Partial<ComponentProps<typeof DemoRoot>> = {}) {
    render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" {...props} />);
    wait(50);
    press("Trade");
    fireEvent.change(within(screen.getByRole("dialog", { name: "New trade" })).getByRole("searchbox"), { target: { value: symbol } });
    press(new RegExp(`^${symbol}`));
    wait(600);
    press("7");
    press("0");
    if (symbol === "BTC") {
      press(/^Leverage \d+X, change/);
      wait(300);
      fireEvent.keyDown(screen.getByRole("slider", { name: "Leverage" }), { key: "End" });
      wait(1000);
      press("Done");
      wait(600);
    }
    press("Review");
    wait(600);
  }

  it("keeps the tap for a position that opens in Safe", () => {
    review("SOL");
    expect(screen.queryByRole("button", { name: /^Hold/ })).toBeNull();
    press("Open long · $70");
    expect(screen.getByRole("button", { name: "Opening long…" })).toBeTruthy();
  });

  it("opens a position in Danger only once it was held, and says so on the button that takes over", () => {
    review("BTC");
    expect(button().textContent).toBe("Hold to open long · $70");
    down();
    wait(710);
    expect(screen.getByRole("button", { name: "Opening long…" }).className).toContain("demo-held");
    wait(1200);
    expect(screen.getByText("Long BTC opened")).toBeTruthy();
  });

  it("holds the second try too", () => {
    review("BTC", { orderAnswer: "rejected" });
    down();
    wait(710);
    wait(1300);
    expect(button().textContent).toBe("Hold to try again");
    tap();
    expect(button().textContent).toBe("Confirm: open long · $70");
    wait(700);
    tap();
    wait(1300);
    expect(screen.getByText("Long BTC opened")).toBeTruthy();
  });

  it("ends the hold and the question when the price moves, and a tap accepts the new one without sending", () => {
    for (const start of [down, tap]) {
      review("BTC", { move: { symbol: "BTC-USD", price: "119000", afterMs: 8000 } });
      wait(8000 - 300 - (performance.now() % 1));
      for (let i = 0; i < 20 && !screen.queryByRole("button", { name: "Accept new price" }); i += 1) {
        if (button().textContent?.startsWith("Hold to")) start();
        wait(100);
      }
      expect(screen.getByRole("button", { name: "Accept new price" })).toBeTruthy();
      wait(2000);
      expect(screen.queryByRole("button", { name: "Opening long…" })).toBeNull();
      press("Accept new price");
      wait(2000);
      expect(button().textContent).toBe("Hold to open long · $70");
      cleanup();
    }
  });

  it("tries again on the price of now: it shows the new figures, starts from rest, and opens at them", () => {
    // $117,000 is past the liquidation price of the first try, $117,256.65.
    const begun = performance.now();
    review("BTC", { orderAnswer: "rejected", move: { symbol: "BTC-USD", price: "117000", afterMs: 9000 } });
    const until = (ms: number) => wait(begun + ms - performance.now());
    down();
    wait(710);
    wait(1300);
    const dialog = () => within(document.querySelector<HTMLElement>("dialog[open]") as HTMLElement);
    expect(dialog().getByText("Liquidation at $117,256.65")).toBeTruthy();
    until(8700);
    up();
    down();
    until(9100);
    // The price moved under the hold: it ended, and the sheet shows what a second try would open.
    expect(button().dataset.hold).toBe("rest");
    expect(dialog().queryByText("Liquidation at $117,256.65")).toBeNull();
    expect(dialog().getByText("$117,000.00")).toBeTruthy();
    expect(dialog().getByText(/^Not placed\. Nothing was charged\./)).toBeTruthy();
    wait(2000);
    expect(screen.queryByRole("button", { name: "Opening long…" })).toBeNull();
    down();
    wait(710);
    wait(1300);
    const result = within(document.querySelector<HTMLElement>("[data-opened]") as HTMLElement);
    expect(result.getByText("Entry price").nextElementSibling?.textContent).toBe("$117,000.00");
  });

  it("tries again on the price of now when it moved while the answer was on its way", () => {
    const begun = performance.now();
    review("SOL", { orderAnswer: "rejected", move: { symbol: "SOL-USD", price: "170", afterMs: 5000 } });
    wait(begun + 4500 - performance.now());
    press("Open long · $70");
    wait(1300);
    const dialog = within(document.querySelector<HTMLElement>("dialog[open]") as HTMLElement);
    expect(dialog.getByText("$170.00")).toBeTruthy();
    press("Try again");
    wait(1300);
    const result = within(document.querySelector<HTMLElement>("[data-opened]") as HTMLElement);
    expect(result.getByText("Entry price").nextElementSibling?.textContent).toBe("$170.00");
  });
});
