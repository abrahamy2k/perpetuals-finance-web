"use client";

import type { KeyboardEvent } from "react";
import { useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountKey } from "@/core/amountInput";
import type { Decimal } from "@/core/decimal";
import { ZERO, cents } from "@/core/decimal";
import { dollars, fixed, liquidationPrice, price, riskPercent } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import type { OrderOutcome } from "@/core/orderFlow";
import type { AmountMode, OrderPreview, OrderTicket, TicketIssue } from "@/core/ticket";
import { evaluateTicket, marginAndSize } from "@/core/ticket";
import type { Direction, Market } from "@/core/types";
import { Glyph } from "./Glyph";
import { Keypad, keypadKeyFromEvent } from "./Keypad";
import { LeverageSheet } from "./LeverageSheet";
import type { VenueAnswer } from "@/core/orderAnswer";
import { ReviewSheet } from "./ReviewSheet";
import { DangerGlyph, InlineNote, PrimaryButton } from "./Sheet";

export interface TicketScreenProps {
  readonly market: LiveMarket;
  readonly available: Decimal;
  readonly initialDirection: Direction;
  readonly initialLeverage: number;
  readonly onBack: () => void;
  readonly onAddFunds: () => void;
  readonly onLeverageChosen: (leverage: number) => void;
  /** How the simulated venue answers the next confirm, and the callbacks for the result. */
  readonly answer: VenueAnswer;
  readonly onAnswered: (answer: VenueAnswer) => void;
  readonly onOpened: (outcome: OrderOutcome) => void;
  readonly onDone: () => void;
}

function asMarket(market: LiveMarket): Market {
  return {
    symbol: market.symbol,
    baseAsset: market.baseAsset,
    name: market.name,
    price: market.price,
    change24h: market.change24h ?? ZERO,
    maxLeverage: market.maxLeverage,
  };
}

/** "$70" for a typed amount: whole dollars without cents, as the ticket shows what was typed. */
function typed(state: AmountInput.AmountInputState): string {
  return AmountInput.display(state);
}

/** The note under the figures (flows.md §8). One at a time, the most pressing first. */
function noteFor(issues: readonly TicketIssue[], preview: OrderPreview | undefined, direction: Direction) {
  const above = issues.find((issue) => issue.type === "aboveAvailable");
  if (above)
    return {
      tone: "neutral" as const,
      text: `You have ${dollars(above.available)} available. Add funds or lower the amount.`,
    };
  const below = issues.find((issue) => issue.type === "belowMinimum");
  if (below)
    return {
      tone: "neutral" as const,
      text: `The smallest margin is ${dollars(below.minimumMargin)}.`,
    };
  if (!preview || preview.assessment.state === "safe") return undefined;
  const move = direction === "long" ? "drop" : "rise";
  const base = `At ${preview.leverage}X, a ${riskPercent(preview.distanceToLiquidation)} ${move} closes this position.`;
  return preview.assessment.state === "danger"
    ? { tone: "danger" as const, text: `${base} It opens in Danger.` }
    : { tone: "neutral" as const, text: base };
}

/**
 * T1, the order ticket (Figma Trade / Order ticket, 1493:2246 and 1492:2188). Market orders; the
 * amount is margin, or size after the switch on the Size row. Leverage opens Abraham's sheet (T2);
 * Review opens T4, which ends on the T5 result.
 */
export function TicketScreen({
  market,
  available,
  initialDirection,
  initialLeverage,
  onBack,
  onAddFunds,
  onLeverageChosen,
  answer,
  onAnswered,
  onOpened,
  onDone,
}: TicketScreenProps) {
  const [direction, setDirection] = useState<Direction>(initialDirection);
  const [leverage, setLeverage] = useState(Math.min(initialLeverage, market.maxLeverage));
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  const [mode, setMode] = useState<AmountMode>("margin");
  const [choosingLeverage, setChoosingLeverage] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const typedValue = AmountInput.value(amount);
  const ticket: OrderTicket = {
    market: asMarket(market),
    direction,
    kind: { type: "market" },
    amount: typedValue,
    amountMode: mode,
    leverage,
    autoClose: {},
  };
  const state = evaluateTicket(ticket, available, market.rules);
  const preview = state.type === "empty" ? undefined : state.preview;
  const issues = state.type === "invalid" ? state.issues : [];
  const note = noteFor(issues, preview, direction);
  const aboveAvailable = issues.some((issue) => issue.type === "aboveAvailable");
  const figures =
    typedValue === undefined || typedValue.isZero() ? { margin: ZERO, size: ZERO } : marginAndSize(typedValue, mode, leverage);
  const side = direction === "long" ? "Long" : "Short";

  function press(key: AmountKey) {
    setAmount((current) => AmountInput.press(current, key).state);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const key = keypadKeyFromEvent(event);
    if (!key) return;
    press(key);
    event.preventDefault();
  }

  function switchMode() {
    const next: AmountMode = mode === "margin" ? "size" : "margin";
    // The other figure becomes what is typed, so the order does not change when the field does.
    const carried = next === "size" ? figures.size : figures.margin;
    setAmount((current) => ({
      ...current,
      text: carried.isZero() ? "" : fixed(cents(carried), 2, false).replace(/\.00$/, ""),
    }));
    setMode(next);
  }

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas" onKeyDown={onKeyDown}>
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" />
      <header className="relative flex h-[72px] shrink-0 items-center justify-center px-16 pt-[28px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="demo-glass absolute top-[28px] left-16 flex size-44 items-center justify-center rounded-full text-icon-primary"
        >
          <Glyph icon="/app/icons/ui/chevron-left.svg" size={22} />
        </button>
        <div className="flex flex-col items-center">
          <h1 className="type-wide-ticker text-text-primary">{market.baseAsset}</h1>
          <button
            type="button"
            onClick={() => setDirection(direction === "long" ? "short" : "long")}
            aria-label={`${side}, ${price(market.price)}. Switch to ${direction === "long" ? "short" : "long"}`}
            className="type-wide-caption flex min-h-24 items-center gap-4 rounded-full px-8 text-text-secondary hover:text-text-primary"
          >
            {side} · {price(market.price)}
            <Glyph icon="/app/icons/ui/arrows-up-down.svg" size={12} />
          </button>
        </div>
      </header>

      <main id="main" className="flex flex-1 flex-col">
        <div className="flex flex-1 flex-col px-16 pt-40">
          <section aria-label="Amount" className="flex flex-col items-center gap-8 text-center">
            <p className="sr-only">{mode === "margin" ? "Margin" : "Size"}</p>
            <output aria-live="polite" className={`type-wide-balance ${aboveAvailable ? "text-text-secondary" : "text-text-primary"}`}>
              {typed(amount)}
            </output>
            <p className="type-wide-caption min-h-20 text-text-primary">
              {preview ? (
                <>
                  {riskPercent(preview.distanceToLiquidation)} <span className="text-text-secondary">to liquidation ·</span> Liquidation at{" "}
                  {liquidationPrice(preview.liquidationPrice, direction)}
                </>
              ) : (
                <span className="text-text-secondary">Enter an amount to see the liquidation price.</span>
              )}
            </p>
            <p className="type-wide-caption text-text-secondary">{dollars(available)} Available</p>
            <button type="button" onClick={onAddFunds} className="type-brand-link min-h-24 px-8 text-brand-accent-soft hover:underline">
              Add funds
            </button>
          </section>

          <div className="mt-24 flex flex-col justify-center empty:hidden">
            {note ? <InlineNote tone={note.tone}>{note.text}</InlineNote> : null}
          </div>

          <dl className="mt-8 flex flex-col">
            <div className="flex h-44 items-center justify-between">
              <dt className="type-wide-label text-text-secondary">Leverage</dt>
              <dd>
                <button
                  type="button"
                  onClick={() => setChoosingLeverage(true)}
                  aria-label={`Leverage ${leverage}X, change`}
                  className="type-wide-label flex min-h-44 items-center gap-8 text-text-primary"
                >
                  {leverage}X{preview && preview.assessment.state === "danger" ? <DangerGlyph /> : null}
                  <Glyph icon="/app/icons/ui/chevron-down.svg" size={18} />
                </button>
              </dd>
            </div>
            <div className="flex h-44 items-center justify-between">
              <dt className="type-wide-label text-text-secondary">{mode === "margin" ? "Size" : "Margin"}</dt>
              <dd>
                <button
                  type="button"
                  onClick={switchMode}
                  aria-label={`${mode === "margin" ? "Size" : "Margin"} ${dollars(mode === "margin" ? figures.size : figures.margin)}. Type ${
                    mode === "margin" ? "size" : "margin"
                  } instead`}
                  className="type-wide-label flex min-h-44 items-center gap-8 text-text-primary"
                >
                  {dollars(mode === "margin" ? figures.size : figures.margin)}
                  <Glyph icon="/app/icons/ui/arrows-up-down.svg" size={18} />
                </button>
              </dd>
            </div>
          </dl>
        </div>

        <div className="demo-input-panel sticky bottom-0 flex flex-col gap-24 px-16 pt-24 pb-24">
          {aboveAvailable ? (
            <PrimaryButton onClick={onAddFunds}>Add funds</PrimaryButton>
          ) : (
            <PrimaryButton disabled={state.type !== "valid"} onClick={() => setReviewing(true)}>
              Review
            </PrimaryButton>
          )}
          <Keypad onPress={press} />
        </div>
      </main>

      <LeverageSheet
        open={choosingLeverage}
        ticket={ticket}
        margin={figures.margin.isZero() ? market.rules.minimumMargin : figures.margin}
        rules={market.rules}
        sizeLabel={(l) =>
          typedValue === undefined || typedValue.isZero() ? dollars(ZERO) : dollars(marginAndSize(typedValue, mode, l).size)
        }
        onDone={(next) => {
          setLeverage(next);
          onLeverageChosen(next);
        }}
        onClose={() => setChoosingLeverage(false)}
      />
      <ReviewSheet
        open={reviewing}
        market={market}
        preview={state.type === "valid" ? state.preview : undefined}
        answer={answer}
        onAnswered={onAnswered}
        onOpened={onOpened}
        onDone={onDone}
        onClose={() => setReviewing(false)}
      />
    </div>
  );
}
