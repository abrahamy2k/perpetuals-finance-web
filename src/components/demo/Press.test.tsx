// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { createMarketData } from "@/core/live";
import type { VenueAnswer } from "@/core/orderAnswer";
import type { OrderOutcome } from "@/core/orderFlow";
import { TicketScreen } from "./TicketScreen";
import { button, endVisit, keys, setUpVisit, sheet, tap, wait } from "./testkit";

/** A press acts only on the button and the figures it landed on, and those stand still while it lasts. */

beforeEach(setUpVisit);
afterEach(endVisit);

const saved = createMarketData({ source: "saved", seed: 1n });

/** $70 on Review: SOL at $57.40 and 5X, or BTC at $45,000.00 and 40X, which opens in Danger. The first try is refused when asked. */
function review({ answer = "filled", danger = false }: { answer?: VenueAnswer; danger?: boolean } = {}) {
  const market = saved.market(danger ? "BTC-USD" : "SOL-USD");
  if (!market) throw new Error("the saved markets");
  const onOpened = vi.fn<(outcome: OrderOutcome) => void>();
  const at = (price: string) => (
    <TicketScreen
      market={{ ...market, price: exact(price) }}
      available={exact("1000")}
      initialDirection="long"
      initialLeverage={danger ? 40 : 5}
      onBack={() => {}}
      onAddFunds={() => {}}
      onLeverageChosen={() => {}}
      answer={answer}
      onAnswered={() => {}}
      onOpened={onOpened}
      onDone={() => {}}
      onView={() => {}}
      stale={false}
    />
  );
  const view = render(at(danger ? "45000" : "57.40"));
  keys("70");
  tap("Review");
  const rejected = () => {
    tap(/^Open long · \$70/);
    wait(1300);
  };
  return { onOpened, rejected, price: (price: string) => view.rerender(at(price)) };
}
const down = (target: HTMLElement) => fireEvent.pointerDown(target, { pointerId: 1, button: 0 });
/** The finger lifts: the browser tells the button that is there now, and clicks it. */
const lift = (target: HTMLElement) => {
  fireEvent.pointerUp(target, { pointerId: 1, button: 0 });
  fireEvent.click(target);
  wait(1300);
};
const primary = () => sheet().getAllByRole("button").at(-1) as HTMLButtonElement;
const shows = (text: string) => sheet().queryAllByText(text).length > 0;

describe("Accept new price", () => {
  it("does not send the order when the price comes back under the finger", () => {
    const { price, onOpened } = review();
    price("58.00");
    down(button("Accept new price"));
    price("57.45");
    expect(primary().textContent).toBe("Open long · $70");
    lift(primary());
    expect(onOpened).not.toHaveBeenCalled();
    expect(button("Open long · $70")).toBeTruthy();
    // The next press is a new one.
    down(primary());
    lift(primary());
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("accepts the figures it landed on", () => {
    const { price } = review();
    price("58.00");
    down(button("Accept new price"));
    price("58.10");
    expect(shows("$58.00")).toBe(true);
    fireEvent.click(primary());
    expect(button("Open long · $70")).toBeTruthy();
  });
});

describe("a second press right after one that slipped off", () => {
  /** Lands, slides away and lifts there: no click comes. */
  const slip = (target: HTMLElement) => {
    down(target);
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0 });
    wait(300);
  };

  it("on Accept new price does not send the order either", () => {
    const { price, onOpened } = review();
    price("58.00");
    slip(button("Accept new price"));
    down(button("Accept new price"));
    price("57.45");
    wait(400);
    lift(primary());
    expect(onOpened).not.toHaveBeenCalled();
  });

  it("is not ended by another finger that lifts elsewhere", () => {
    const { price, onOpened } = review();
    price("58.00");
    down(button("Accept new price"));
    fireEvent.pointerDown(document.body, { pointerId: 2, button: 0 });
    fireEvent.pointerUp(document.body, { pointerId: 2, button: 0 });
    wait(700);
    price("57.45");
    lift(primary());
    expect(onOpened).not.toHaveBeenCalled();
  });

  it("on Try again stands on its own figures, and sends nothing past 0.50%", () => {
    const { price, rejected, onOpened } = review({ answer: "rejected" });
    rejected();
    slip(button("Try again"));
    down(button("Try again"));
    wait(400);
    price("57.45");
    expect(shows("$57.40")).toBe(true);
    price("57.80");
    lift(button("Try again"));
    expect(onOpened).not.toHaveBeenCalled();
  });
});

describe("Try again", () => {
  it("follows every price until it is pressed, stands still while it is, and sends what was on screen", () => {
    const { price, rejected, onOpened } = review({ answer: "rejected" });
    rejected();
    price("57.41");
    expect(shows("$57.41")).toBe(true);
    down(button("Try again"));
    price("57.45");
    price("57.50");
    expect(shows("$57.41")).toBe(true);
    lift(button("Try again"));
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the price has moved 0.50% before the finger lifts", () => {
    const { price, rejected, onOpened } = review({ answer: "rejected" });
    rejected();
    down(button("Try again"));
    price("57.687");
    expect(shows("$57.69")).toBe(true);
    lift(button("Try again"));
    expect(onOpened).not.toHaveBeenCalled();
    expect(button("Try again")).toBeTruthy();
  });

  it("goes on following the price when the finger leaves without pressing", () => {
    const { price, rejected } = review({ answer: "rejected" });
    rejected();
    down(button("Try again"));
    price("57.45");
    expect(shows("$57.40")).toBe(true);
    fireEvent.pointerCancel(button("Try again"), { pointerId: 1 });
    expect(shows("$57.45")).toBe(true);
  });

  it("the same with a key", () => {
    const { price, rejected, onOpened } = review({ answer: "rejected" });
    rejected();
    fireEvent.keyDown(button("Try again"), { key: " " });
    price("57.70");
    fireEvent.keyUp(button("Try again"), { key: " " });
    fireEvent.click(button("Try again"));
    wait(1300);
    expect(onOpened).not.toHaveBeenCalled();
  });
});

describe("the question of an order that opens in Danger", () => {
  const ask = () => {
    const danger = review({ danger: true, answer: "rejected" });
    fireEvent.click(button(/^Hold to open long/));
    wait(800);
    fireEvent.click(button(/^Confirm: open long/));
    wait(1300);
    // Refused: from here the figures follow the price.
    expect(button("Hold to try again")).toBeTruthy();
    fireEvent.click(button("Hold to try again"));
    expect(button("Confirm: open long · $70")).toBeTruthy();
    return danger;
  };

  it("stays with its figures through several small moves, with no time limit, and the answer sends those", () => {
    const { price, onOpened } = ask();
    for (const to of ["45100", "45200", "44950", "45050"]) {
      price(to);
      wait(4000);
      expect(button("Confirm: open long · $70")).toBeTruthy();
      expect(shows("$45,000.00")).toBe(true);
    }
    fireEvent.click(button("Confirm: open long · $70"));
    wait(1300);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("leaves nothing behind when the price ends it: a click with no finger and no key is heard on what comes next", () => {
    const { price } = review({ danger: true });
    fireEvent.click(button(/^Hold to open long/));
    expect(button("Confirm: open long · $70")).toBeTruthy();
    price("45300");
    fireEvent.click(button("Accept new price"));
    expect(button(/^Hold to open long/)).toBeTruthy();
  });

  it("goes back at 0.50%, sends nothing, and the figures follow the price again", () => {
    const { price, onOpened } = ask();
    price("45100");
    price("45225");
    expect(button("Hold to try again")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Confirm/ })).toBeNull();
    expect(shows("$45,225.00")).toBe(true);
    price("45230");
    expect(shows("$45,230.00")).toBe(true);
    wait(2000);
    expect(onOpened).not.toHaveBeenCalled();
  });
});
