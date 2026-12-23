// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { createMarketData } from "@/core/live";
import type { VenueAnswer } from "@/core/orderAnswer";
import { DemoRoot } from "./DemoRoot";
import { TicketScreen } from "./TicketScreen";

beforeEach(() => {
  vi.useFakeTimers();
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
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string | RegExp) => {
  const open = document.querySelector<HTMLElement>("dialog[open]");
  const button = (open ? within(open) : screen).getAllByRole("button", { name }).at(-1);
  if (!button) throw new Error(`No button ${String(name)}`);
  fireEvent.click(button);
};
const keys = (text: string) => {
  for (const key of text) tap(key === "." ? "Decimal point" : key);
};
const caption = () => document.getElementById("limit-caption")?.textContent;
const field = () => screen.getByLabelText<HTMLInputElement>("Limit price");
const review = () => screen.getByRole<HTMLButtonElement>("button", { name: "Review" });
const dialog = () => within(document.querySelector<HTMLElement>("dialog[open]") as HTMLElement);

/** SOL's ticket, whose price the test sets. */
function ticket(answer: VenueAnswer = "filled", more: Partial<ComponentProps<typeof TicketScreen>> = {}) {
  const sol = createMarketData({ source: "saved", seed: 1n }).market("SOL-USD");
  if (!sol) throw new Error("SOL");
  const onOpened = vi.fn();
  const at = (price: string) => (
    <TicketScreen
      market={{ ...sol, price: exact(price) }}
      available={exact("1000")}
      initialDirection="long"
      initialLeverage={5}
      onBack={() => {}}
      onAddFunds={() => {}}
      onLeverageChosen={() => {}}
      answer={answer}
      onAnswered={() => {}}
      onOpened={onOpened}
      onDone={() => {}}
      onView={() => {}}
      stale={false}
      {...more}
    />
  );
  const view = render(at("57.41"));
  tap("Limit");
  return { onOpened, price: (price: string) => view.rerender(at(price)) };
}
const amount = () => {
  tap(/^Margin \$0, type with the keypad/);
  keys("70");
};

describe("a limit the market is already past, on the ticket", () => {
  it("is told under the price, before any amount, and cannot be reviewed", () => {
    ticket();
    keys("60");
    expect(caption()).toBe("SOL is already below $60.00. Set a lower price or use Market.");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    amount();
    expect(review().disabled).toBe(true);
    expect(document.body.textContent).not.toContain("Opens if SOL reaches $60.00");
  });

  it("reads the other way for a short, and changes with the side", () => {
    ticket();
    keys("55");
    amount();
    expect(caption()).toBe("Opens if SOL reaches $55.00");
    expect(review().disabled).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: "Short" }));
    expect(caption()).toBe("SOL is already above $55.00. Set a higher price or use Market.");
    expect(review().disabled).toBe(true);
  });

  it("offers to review, not to add funds, while the price is what is wrong", () => {
    ticket();
    keys("60");
    tap(/^Margin \$0, type with the keypad/);
    keys("5000");
    expect(screen.queryByRole("button", { name: "Add funds" })).toBeNull();
    expect(review().disabled).toBe(true);
  });

  it("changes as the price does, both ways", () => {
    const { price } = ticket();
    keys("57.20");
    amount();
    expect(review().disabled).toBe(false);
    price("57.19");
    expect(caption()).toBe("SOL is already below $57.20. Set a lower price or use Market.");
    expect(review().disabled).toBe(true);
    price("57.20");
    expect(caption()).toBe("Opens if SOL reaches $57.20");
    expect(review().disabled).toBe(false);
  });

  it("starts 0.5% away on its own side, changes with the side, and follows the price until it is edited", () => {
    const { price } = ticket();
    expect(field().value).toBe("$57.12");
    fireEvent.click(screen.getByRole("radio", { name: "Short" }));
    expect(field().value).toBe("$57.70");
    fireEvent.click(screen.getByRole("radio", { name: "Long" }));
    expect(field().value).toBe("$57.12");
    amount();
    price("57.02");
    expect(field().value).toBe("$56.73");
    expect(review().disabled).toBe(false);
    fireEvent.focus(field());
    fireEvent.keyDown(field(), { key: "5" });
    fireEvent.keyDown(field(), { key: "0" });
    price("58.00");
    expect(field().value).toBe("$50");
    fireEvent.click(screen.getByRole("radio", { name: "Short" }));
    expect(field().value).toBe("$50");
  });

  it("emptied and left, goes back to where it starts", () => {
    const { price } = ticket();
    keys("5");
    tap("Delete");
    expect(field().value).toBe("");
    amount();
    expect(field().value).toBe("$57.12");
    price("60.00");
    expect(field().value).toBe("$59.70");
    expect(review().disabled).toBe(false);
  });

  it("an ordinary move does not stop someone who only chose Limit", () => {
    const { price } = ticket();
    amount();
    tap("Review");
    price("57.20");
    expect(dialog().getByRole<HTMLButtonElement>("button", { name: "Place limit long · $70" }).disabled).toBe(false);
  });
});

describe("a price that crosses the limit under Review", () => {
  function reviewed(answer?: VenueAnswer, onUnknown?: () => string) {
    const view = ticket(answer, onUnknown ? { onUnknown } : {});
    keys("57");
    amount();
    tap("Review");
    return view;
  }

  it("stops the order before it is sent, and lets it go if the price comes back", () => {
    const { price } = reviewed();
    price("56.90");
    expect(dialog().getByText("SOL is already below $57.00. Set a lower price or use Market.")).toBeTruthy();
    expect(dialog().getByRole<HTMLButtonElement>("button", { name: "Place limit long · $70" }).disabled).toBe(true);
    price("57.00");
    expect(dialog().getByRole<HTMLButtonElement>("button", { name: "Place limit long · $70" }).disabled).toBe(false);
  });

  it("refuses it if it crosses while the answer is on its way: nothing is placed, and it says why once", () => {
    const { price, onOpened } = reviewed();
    tap("Place limit long · $70");
    price("56.90");
    wait(1300);
    expect(dialog().getByText("Not placed. Nothing was charged. SOL is already below $57.00.")).toBeTruthy();
    expect(dialog().queryByText(/Set a lower price/)).toBeNull();
    expect(dialog().getByRole<HTMLButtonElement>("button", { name: "Try again" }).disabled).toBe(true);
    expect(onOpened).not.toHaveBeenCalled();
    price("57.30");
    expect(dialog().getByText("Not placed. Nothing was charged.")).toBeTruthy();
    tap("Try again");
    wait(1300);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("holds the prefilled price still, as the order does", () => {
    const { price } = ticket();
    amount();
    tap("Review");
    expect(dialog().getByText("$57.12")).toBeTruthy();
    price("57.60");
    expect(dialog().getByText("$57.12")).toBeTruthy();
    price("57.00");
    expect(dialog().getByText(/^SOL is already below \$57\.12\./)).toBeTruthy();
    tap("Close");
    expect(field().value).toBe("$56.71");
  });

  it("an order with no answer was sent when it was right: it is not refused for the price of later", () => {
    const onUnknown = vi.fn(() => "sent");
    const { price } = reviewed("unknown", onUnknown);
    tap("Place limit long · $70");
    price("56.90");
    wait(1300);
    expect(onUnknown).toHaveBeenCalledTimes(1);
    expect(dialog().queryByText(/^Not placed/)).toBeNull();
  });
});

describe("an order that never left", () => {
  it("says that, whatever the ticket would say of it by then", () => {
    vi.useFakeTimers();
    const { price } = ticket("notSent");
    keys("50");
    amount();
    tap("Review");
    wait(400);
    tap(/^Place limit long/);
    price("49.00");
    wait(1300);
    expect(dialog().getByText("Not sent. Nothing was charged. Check your connection.")).toBeTruthy();
    expect(dialog().queryByText(/^Not placed/)).toBeNull();
  });
});

describe("in the whole app", () => {
  const start = (props: Partial<ComponentProps<typeof DemoRoot>> = {}) => {
    render(<DemoRoot sendOutcome="sent" addFundsOutcome="added" orderAnswer="filled" closeAnswer="done" marginAnswer="done" feed="frozen" {...props} />);
    wait(50);
    tap("Trade");
    fireEvent.change(dialog().getByRole("searchbox"), { target: { value: "SOL" } });
    tap(/^SOL/);
    wait(600);
    tap("Limit");
  };

  it("no way through the ticket opens a position at the worse price", () => {
    start();
    keys("200");
    amount();
    expect(review().disabled).toBe(true);
    fireEvent.click(review());
    wait(5000);
    tap("Back");
    tap("Positions");
    expect(screen.queryByText(/Limit long/)).toBeNull();
    expect(screen.getByText(/^3 open/)).toBeTruthy();
  });

  it("a limit placed below the price rests, and opens at its own price once the market comes to it", () => {
    start({ move: { symbol: "SOL-USD", price: "179.50", afterMs: 20_000 } });
    keys("180");
    amount();
    tap("Review");
    tap("Place limit long · $70");
    wait(1300);
    tap("Done");
    wait(600);
    tap("Positions");
    expect(screen.getByText(/^3 open/)).toBeTruthy();
    for (let i = 0; i < 20; i += 1) wait(1000);
    expect(screen.getByText(/^4 open/)).toBeTruthy();
    expect(screen.getByText(/Entry \$180\.00/)).toBeTruthy();
  });

  it("one that was sent while it was right and is found late is placed as it was sent", () => {
    start({ orderAnswer: "unknown", resolveAfterMs: 4000 });
    keys("180");
    amount();
    tap("Review");
    tap("Place limit long · $70");
    for (let i = 0; i < 6; i += 1) wait(1000);
    expect(screen.getByText("SOL limit long placed")).toBeTruthy();
  });
});
