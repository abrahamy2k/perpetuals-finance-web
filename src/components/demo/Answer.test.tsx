// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exact } from "@/core/decimal";
import { price as priceText } from "@/core/format";
import { createMarketData } from "@/core/live";
import type { VenueAnswer } from "@/core/orderAnswer";
import type { OrderOutcome } from "@/core/orderFlow";
import type { Direction } from "@/core/types";
import { TicketScreen } from "./TicketScreen";
import { endVisit, keys, setUpVisit, sheet, tap, wait } from "./testkit";

/** The price of an opening is the price when the answer comes. SOL is reviewed at $57.40, so 0.5% is $0.287. */

beforeEach(setUpVisit);
afterEach(endVisit);

const sol = createMarketData({ source: "saved", seed: 1n }).market("SOL-USD");
if (!sol) throw new Error("SOL");

function sent(direction: Direction = "long", answer: VenueAnswer = "filled", takeProfit?: string) {
  const onOpened = vi.fn<(outcome: OrderOutcome) => void>();
  const onUnknown = vi.fn(() => "pending-1");
  const at = (price: string) => (
    <TicketScreen
      market={{ ...sol!, price: exact(price) }}
      available={exact("1000")}
      initialDirection={direction}
      initialLeverage={5}
      onBack={() => {}}
      onAddFunds={() => {}}
      onLeverageChosen={() => {}}
      answer={answer}
      onAnswered={() => {}}
      onOpened={onOpened}
      onDone={() => {}}
      onView={() => {}}
      onUnknown={onUnknown}
      stale={false}
    />
  );
  const view = render(at("57.40"));
  keys("70");
  if (takeProfit) {
    fireEvent.click(screen.getByRole("switch", { name: "Auto close" }));
    fireEvent.focus(sheet().getByLabelText("Take profit price"));
    for (const key of takeProfit) fireEvent.keyDown(sheet().getByLabelText("Take profit price"), { key });
    tap("Set");
    wait(400);
  }
  tap("Review");
  tap(/^Open (long|short) · \$70/);
  return { onOpened, onUnknown, price: (price: string) => view.rerender(at(price)) };
}
const opened = (onOpened: ReturnType<typeof sent>["onOpened"]) => {
  expect(onOpened).toHaveBeenCalledTimes(1);
  const { preview } = onOpened.mock.calls[0]![0];
  return [priceText(preview.entryPrice), preview.margin.toFixed(2), preview.size.toFixed(2)];
};
const MOVED = "Not placed. Nothing was charged. SOL moved more than 0.5%.";

describe("the price of an opening", () => {
  it.each<[Direction, string]>([
    ["long", "57.687"],
    ["short", "57.113"],
  ])("a %s opens at exactly 0.5%% against it, at that price", (direction, price) => {
    const { onOpened, price: to } = sent(direction);
    to(price);
    wait(1300);
    expect(opened(onOpened)).toEqual([priceText(exact(price)), "70.00", "350.00"]);
  });

  it.each<[Direction, string]>([
    ["long", "57.6871"],
    ["short", "57.1129"],
  ])("a %s just past it is not placed, and says why", (direction, price) => {
    const { onOpened, price: to } = sent(direction);
    to(price);
    wait(1300);
    expect(onOpened).not.toHaveBeenCalled();
    expect(sheet().getByText(MOVED)).toBeTruthy();
  });

  it.each<[Direction, string]>([
    ["long", "55.00"],
    ["short", "60.00"],
  ])("a %s opens at the better price, with the figures of that price on its result", (direction, price) => {
    const { onOpened, price: to } = sent(direction);
    to(price);
    wait(1300);
    expect(opened(onOpened)).toEqual([`$${price}`, "70.00", "350.00"]);
    const { preview } = onOpened.mock.calls[0]![0];
    expect(preview.quantity.times(exact(price)).toFixed(2)).toBe("350.00");
    expect(sheet().getAllByText(`$${price}`).length).toBeGreaterThan(0);
    expect(sheet().getAllByText(new RegExp(priceText(preview.liquidationPrice).replace("$", "\\$"))).length).toBeGreaterThan(0);
  });

  it("is not placed when that price has passed its take profit", () => {
    const { onOpened, price: to } = sent("long", "filled", "57.50");
    to("57.55");
    wait(1300);
    expect(onOpened).not.toHaveBeenCalled();
    expect(sheet().getByText("Not placed. Nothing was charged.")).toBeTruthy();
    expect(sheet().getByText(/^Set the take profit above the current price, \$57\.55\. Edit Auto close\.$/)).toBeTruthy();
  });

  it("an answer that never comes keeps the price it was sent at, whatever the price does meanwhile", () => {
    const { onUnknown, price: to } = sent("long", "unknown", "57.50");
    to("58.50");
    wait(1300);
    expect(onUnknown).toHaveBeenCalledTimes(1);
    const [preview] = onUnknown.mock.calls[0] as unknown as [OrderOutcome["preview"]];
    expect(priceText(preview.entryPrice)).toBe("$57.40");
  });
});
