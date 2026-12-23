"use client";

import { availableNote, distanceLine, distanceText, hasLiquidationPrice, limitPassedText, rowStateLabel, secondPositionNotice } from "@/core/copy";
import type { PendingOutcome, PendingWrite } from "@/core/pending";
import { duplicateCheck, duplicateNotice } from "@/core/pending";
import { switchSide } from "@/core/ticketSide";
import type { KeyboardEvent } from "react";
import { useState } from "react";
import * as AmountInput from "@/core/amountInput";
import { autoCloseNotice } from "@/core/autoCloseForm";
import type { AmountKey } from "@/core/amountInput";
import type { Decimal } from "@/core/decimal";
import { ZERO, cents } from "@/core/decimal";
import { dollars, fixed, liquidationPrice, price, priceScale, riskPercent } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import type { VenueAnswer } from "@/core/orderAnswer";
import type { OrderOutcome } from "@/core/orderFlow";
import type { AmountMode, OrderPreview, OrderTicket, TicketIssue } from "@/core/ticket";
import { evaluateTicket, isLimitPassed, limitStart, marginAndSize, orderPreview } from "@/core/ticket";
import type { AutoClose, Direction, Market } from "@/core/types";
import { CoinTitle } from "./CoinMark";
import type { ClosedSummary } from "./endings";
import { fittingSize } from "./fittingSize";
import { Glyph } from "./Glyph";
import { Keypad, keypadKey } from "./Keypad";
import { AutoCloseSheet } from "./AutoCloseSheet";
import { LeverageSheet } from "./LeverageSheet";
import { ReviewSheet } from "./ReviewSheet";
import { TRADING_PAUSED } from "./StaleNote";
import { useTyping } from "./useTyping";
import { DangerGlyph, InlineNote, PrimaryButton, useStill } from "./Sheet";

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
  readonly onDone: (outcome: OrderOutcome) => void;
  /** The position it opened has ended while its result is on screen. */
  readonly ended?: ClosedSummary | undefined;
  /** From the result of a position: View position. */
  readonly onView: (outcome: OrderOutcome) => void;
  /** The market is Stale: writes pause until a fresh mark. */
  readonly stale: boolean;
  /** Open positions per "{market}:{side}", for the second position notice. */
  readonly openSides?: ReadonlyMap<string, number> | undefined;
  /** Writes still being checked: the same order is blocked, another in this market and side warned. */
  readonly pendingWrites?: readonly PendingWrite[] | undefined;
  /** An unknown order becomes a Pending item in the account; Review keeps showing it until it clears. */
  readonly onUnknown?: ((preview: OrderPreview) => string) | undefined;
  /** The order was on its way when this screen went: the account finishes it. */
  readonly onLeft?: ((preview: OrderPreview) => void) | undefined;
  /** The outcome of the pending order this ticket sent, when it clears while Review is open. */
  readonly resolutions?: ReadonlyMap<string, PendingOutcome | "stillChecking"> | undefined;
  /** Review closed: a pending order it showed now reports by banner. */
  readonly onReviewClosed?: (() => void) | undefined;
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

/** The note under the figures. One at a time, the most pressing first. */
function noteFor(
  issues: readonly TicketIssue[],
  preview: OrderPreview | undefined,
  direction: Direction,
  autoCloseNote: string | undefined,
) {
  if (issues.some((issue) => issue.type === "limitPriceMissing")) return { tone: "neutral" as const, text: "Enter a limit price." };
  const above = issues.find((issue) => issue.type === "aboveAvailable" || issue.type === "aboveAvailableWithFee");
  if (above) return { tone: "neutral" as const, text: availableNote(above) };
  const below = issues.find((issue) => issue.type === "belowMinimum");
  if (below)
    return {
      tone: "neutral" as const,
      text: `The smallest margin is ${dollars(below.minimumMargin)}.`,
    };
  if (autoCloseNote) return { tone: "neutral" as const, text: `${autoCloseNote} Edit Auto close.` };
  if (!preview || preview.assessment.state === "safe") return undefined;
  return preview.assessment.state === "danger"
    ? { tone: "danger" as const, text: `Opens in Danger.\nA ${riskPercent(preview.distanceToLiquidation)} ${direction === "long" ? "drop" : "rise"} liquidates it.` }
    : { tone: "neutral" as const, text: rowStateLabel(preview.assessment) ?? "" };
}

/**
 * The order ticket. Market orders; the
 * amount is margin, or size after the switch on the Size row. Leverage opens its own sheet;
 * Review opens its sheet, which ends on the result.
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
  ended,
  onView,
  stale,
  openSides,
  pendingWrites = [],
  onUnknown,
  onLeft,
  resolutions,
  onReviewClosed,
}: TicketScreenProps) {
  const [direction, setDirection] = useState<Direction>(initialDirection);
  // "Auto close cleared. Set it again for this short." after a switch with Auto close set.
  const [sideNotice, setSideNotice] = useState<string | undefined>(undefined);
  const [sideSpoken, setSideSpoken] = useState("");
  const [leverage, setLeverage] = useState(Math.min(initialLeverage, market.maxLeverage));
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  const [mode, setMode] = useState<AmountMode>("margin");
  const [choosingLeverage, setChoosingLeverage] = useState(false);
  // While the Leverage sheet is open the ticket follows its ruler; Done keeps it, closing restores the chosen one.
  const [draftLeverage, setDraftLeverage] = useState<number | undefined>(undefined);
  const [reviewing, setReviewing] = useState(false);
  const [settingAutoClose, setSettingAutoClose] = useState(false);
  const [autoClose, setAutoClose] = useState<AutoClose>({});
  const [isLimit, setIsLimit] = useState(false);
  const [limitPrice, setLimitPrice] = useState(() => AmountInput.amountInput(7, priceScale(market.price)));
  const [target, setTarget] = useState<"amount" | "limit">("amount");
  // The prefilled limit price is selected on focus: the first key replaces it.
  const [limitSelected, setLimitSelected] = useState(false);
  // Until it is edited the limit price stays 0.5% from the current one, on its own side. Under Review it holds still,
  // as the order does.
  const [limitEdited, setLimitEdited] = useState(false);
  const [limitReviewed, setLimitReviewed] = useState<string | undefined>(undefined);

  const shownLeverage = draftLeverage ?? leverage;
  const typedValue = AmountInput.value(amount);
  const prefill = () => {
    const start = limitStart(direction, market.price);
    return start.toFixed(priceScale(start));
  };
  const limitInput = limitEdited ? limitPrice : { ...limitPrice, text: limitReviewed ?? prefill() };
  const limitValue = AmountInput.value(limitInput);
  // Said under the price itself, before any amount: "Opens if SOL reaches $60.00" would not be true.
  const limitPassed = isLimit && limitValue?.greaterThan(0) && isLimitPassed(direction, limitValue, market.price) ? limitPassedText(market.baseAsset, direction, limitValue) : undefined;
  const limitProblem = limitPassed && `${limitPassed.said} ${limitPassed.fix}`;
  const ticket: OrderTicket = {
    market: asMarket(market),
    direction,
    kind: isLimit ? { type: "limit", price: limitValue ?? ZERO } : { type: "market" },
    amount: typedValue,
    amountMode: mode,
    leverage: shownLeverage,
    autoClose,
  };
  const state = evaluateTicket(ticket, available, market.rules);
  const openCount = openSides?.get(`${market.symbol}:${direction}`) ?? 0;
  const secondPosition = openCount > 0 ? secondPositionNotice(market.baseAsset, direction, openCount) : undefined;
  // Under Review the ticket stays as it was: the position that opens from it is not its second one.
  const notice = useStill(secondPosition, reviewing);
  const preview = state.type === "empty" ? undefined : state.preview;
  const duplicate = duplicateCheck(pendingWrites, {
    kind: "order",
    marketSymbol: market.symbol,
    direction,
    orderType: isLimit ? "limit" : "market",
    margin: preview?.margin ?? ZERO,
    leverage: shownLeverage,
  });
  const duplicateText = duplicateNotice(duplicate, market.baseAsset, direction);
  const issues = state.type === "invalid" ? state.issues : [];
  // Auto close is checked against the reference price and the liquidation price, so it needs figures even
  // before an amount: those use the minimum margin, whose distance is the same at any margin.
  const reference = ticket.kind.type === "limit" ? ticket.kind.price : market.price;
  const basisPreview = reference.isZero() ? undefined : orderPreview(ticket, figuresMargin(), market.rules);
  const autoCloseIssue = issues.find((issue) => issue.type === "takeProfitWrongSide" || issue.type.startsWith("stopLoss"));
  const autoCloseNote =
    autoCloseIssue && basisPreview
      ? autoCloseNotice(
          autoCloseIssue,
          { direction, referencePrice: reference, leverage: shownLeverage, liquidationPrice: basisPreview.liquidationPrice },
          isLimit,
        )
      : undefined;
  const note = noteFor(issues, preview, direction, autoCloseNote);
  const aboveAvailable = issues.some((issue) => issue.type === "aboveAvailable" || issue.type === "aboveAvailableWithFee");
  const figures =
    typedValue === undefined || typedValue.isZero() ? { margin: ZERO, size: ZERO } : marginAndSize(typedValue, mode, shownLeverage);

  /** Long or Short: amount, leverage and order type stay; a set Auto close belongs to the other side and is cleared. */
  function chooseSide(next: Direction) {
    if (next === direction) return;
    const switched = switchSide(ticket, next);
    setDirection(next);
    setAutoClose(switched.ticket.autoClose);
    setSideNotice(switched.notice);
    const after = typedValue === undefined || typedValue.isZero() ? undefined : orderPreview(switched.ticket, typedValue, market.rules);
    setSideSpoken(
      `${next === "long" ? "Long" : "Short"}.${after ? ` ${distanceLine(after.distanceToLiquidation, after.liquidationPrice, next)}.` : ""}`,
    );
  }

  function figuresMargin(): Decimal {
    const typedNow = AmountInput.value(amount);
    if (typedNow === undefined || typedNow.isZero()) return market.rules.minimumMargin;
    return marginAndSize(typedNow, mode, shownLeverage).margin;
  }

  function chooseKind(limit: boolean) {
    setIsLimit(limit);
    if (limit && AmountInput.isEmpty(limitPrice)) setLimitEdited(false);
    setTarget(limit ? "limit" : "amount");
    // The keypad now types into the prefilled price, which is selected: the first key replaces it.
    setLimitSelected(limit);
  }


  function pressLimit(key: AmountKey) {
    setLimitPrice(AmountInput.pressSelected(limitInput, key, limitSelected).state);
    setLimitEdited(true);
    setLimitSelected(false);
  }

  function press(key: AmountKey) {
    if (isLimit && target === "limit") pressLimit(key);
    else setAmount((current) => AmountInput.press(current, key).state);
  }

  function pasted(text: string) {
    if (isLimit && target === "limit") {
      const read = AmountInput.paste(limitInput, text);
      if (!read.accepted) return;
      setLimitPrice(read.state);
      setLimitEdited(true);
      setLimitSelected(false);
    } else setAmount((current) => AmountInput.paste(current, text).state);
  }
  const root = useTyping<HTMLDivElement>(press, pasted);

  /** The keypad types into the amount. A limit price left empty goes back to where it starts. */
  function chooseAmount() {
    setTarget("amount");
    if (AmountInput.isEmpty(limitPrice)) setLimitEdited(false);
  }

  function openReview() {
    if (isLimit && !limitEdited) setLimitReviewed(limitInput.text);
    setReviewing(true);
  }

  function switchMode() {
    const next: AmountMode = mode === "margin" ? "size" : "margin";
    // The other figure becomes what is typed, so the order does not change when the field does.
    const carried = next === "size" ? figures.size : figures.margin;
    setAmount(carried.isZero() ? AmountInput.amountInput() : (current) => AmountInput.fill(current, fixed(cents(carried), 2, false).replace(/\.00$/, "")));
    setMode(next);
  }

  return (
    <div ref={root} className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px]" />
      <header className="grid h-[72px] shrink-0 grid-cols-[44px_1fr_44px] items-center gap-8 px-16 pt-[28px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="demo-glass flex size-44 items-center justify-center rounded-full text-icon-primary"
        >
          <Glyph icon="/app/icons/ui/chevron-left.svg" size={22} />
        </button>
        <CoinTitle mark={market.mark} ticker={market.baseAsset} subtitle={price(market.price)} />
        <span aria-hidden="true" />
      </header>

      <main id="main" className="flex flex-1 flex-col">
        <div className="px-16 pt-8">
          <SidePicker side={direction} onChange={chooseSide} />
          <span role="status" aria-live="polite" className="sr-only">
            {sideSpoken}
          </span>
        </div>
        {/* The scroll content keeps 16 px above the Review bar. */}
        <div className={`flex flex-1 flex-col px-16 pb-16 ${isLimit ? "pt-12" : "pt-16"}`}>
          {isLimit ? (
            <div className="mb-8 flex flex-col gap-8">
              <label htmlFor="limit-price" className="type-wide-caption text-text-secondary">
                Limit price
              </label>
              <div className="relative">
                <input
                  id="limit-price"
                  inputMode="none"
                  autoComplete="off"
                  value={AmountInput.isEmpty(limitInput) ? "" : AmountInput.display(limitInput)}
                  placeholder="$0.00"
                  onChange={() => undefined}
                  onFocus={(event) => {
                    setTarget("limit");
                    if (!AmountInput.isEmpty(limitInput)) {
                      event.currentTarget.select();
                      setLimitSelected(true);
                    }
                  }}
                  onKeyDown={(event) => {
                    const key = keypadKey(event);
                    if (!key) return;
                    event.preventDefault();
                    pressLimit(key);
                  }}
                  onPaste={(event) => {
                    event.preventDefault();
                    pasted(event.clipboardData.getData("text"));
                  }}
                  aria-invalid={limitPassed !== undefined}
                  aria-describedby="limit-caption"
                  className={`demo-field-input type-wide-label h-[50px] w-full rounded-[14px] px-16 placeholder:text-text-muted ${limitSelected ? "text-transparent" : "text-text-primary"} ${
                    target === "limit" ? "outline-2 outline-brand-accent" : ""
                  }`}
                />
                {limitSelected && !AmountInput.isEmpty(limitInput) ? (
                  <span
                    aria-hidden="true"
                    className="type-wide-label pointer-events-none absolute top-1/2 left-16 -translate-y-1/2 rounded-[2px] bg-brand-accent/40 text-text-primary"
                  >
                    {AmountInput.display(limitInput)}
                  </span>
                ) : null}
              </div>
              {/* Room for two lines, so nothing under it moves while the price is typed. */}
              <p id="limit-caption" className="type-wide-caption min-h-32 text-text-secondary">
                {limitProblem ??
                  (limitValue?.greaterThan(0) ? `Opens if ${market.baseAsset} reaches ${price(limitValue)}` : "The order opens when the price reaches this.")}
              </p>
            </div>
          ) : null}
          <section aria-label="Amount" className="@container flex flex-col items-center gap-4 text-center">
            <p className="type-wide-label text-text-secondary">{mode === "margin" ? "Margin" : "Size"}</p>
            <button
              type="button"
              onClick={chooseAmount}
              aria-label={`${mode === "margin" ? "Margin" : "Size"} ${typed(amount)}${isLimit ? ", type with the keypad" : ""}`}
              className={`rounded-[16px] px-12 ${isLimit && target === "amount" ? "outline-2 outline-offset-2 outline-brand-accent" : ""}`}
            >
              <output aria-live="polite" style={{ fontSize: fittingSize(typed(amount), 24) }} className={`type-wide-balance ${aboveAvailable ? "text-text-secondary" : "text-text-primary"}`}>
                {typed(amount)}
              </output>
            </button>
            <p className="type-wide-caption mt-4 min-h-20 text-text-secondary">
              {preview ? (
                <>
                  <span className="text-text-primary">{distanceText(preview.distanceToLiquidation, preview.liquidationPrice)}</span> to liquidation
                  {hasLiquidationPrice(preview.liquidationPrice) ? (
                    <>
                      {" "}
                      at <span className="text-text-primary">{liquidationPrice(preview.liquidationPrice, direction)}</span>
                    </>
                  ) : null}
                </>
              ) : (
                `${dollars(available)} available`
              )}
            </p>
            {preview ? null : (
              <button type="button" onClick={onAddFunds} className="type-brand-link min-h-24 px-8 text-brand-accent-soft hover:underline">
                Add funds
              </button>
            )}
          </section>

          <div className="mt-16 flex flex-col justify-center empty:hidden">
            {note ? <InlineNote tone={note.tone}>{note.text}</InlineNote> : null}
          </div>

          <div className="demo-ticket-rows mt-16 flex flex-col rounded-[20px] px-16 py-8">
            <dl className="flex flex-col">
              <div className="flex h-44 items-center justify-between">
                <dt className="type-wide-label text-text-secondary">Order type</dt>
                <dd>
                  <div role="group" aria-label="Order type" className="flex h-32 items-center rounded-full bg-[rgba(255,255,255,0.06)] p-2">
                    {(["Market", "Limit"] as const).map((kind) => {
                      const selected = (kind === "Limit") === isLimit;
                      return (
                        <button
                          key={kind}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => chooseKind(kind === "Limit")}
                          className={`type-wide-caption h-28 rounded-full px-12 ${selected ? "bg-surface-glass-strong text-text-primary" : "text-text-secondary"}`}
                        >
                          {kind}
                        </button>
                      );
                    })}
                  </div>
                </dd>
              </div>
              <div className="flex h-44 items-center justify-between">
                <dt className="type-wide-label text-text-secondary">Leverage</dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => setChoosingLeverage(true)}
                    aria-label={`Leverage ${shownLeverage}X, change`}
                    className="type-wide-label flex min-h-44 items-center gap-8 text-text-primary"
                  >
                    {shownLeverage}X{preview && preview.assessment.state === "danger" ? <DangerGlyph /> : null}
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
            {/* Notice / Inline Neutral, no glyph, between Size and Auto close. */}
            {duplicateText ? (
              <p role="status" className="demo-note type-wide-caption my-4 rounded-[16px] px-16 py-12 text-left text-text-secondary">
                {duplicateText}
              </p>
            ) : null}
            {sideNotice ? (
              <p role="status" className="demo-note type-wide-caption my-4 rounded-[16px] px-16 py-12 text-left text-text-secondary">
                {sideNotice}
              </p>
            ) : null}
            {notice ? (
              <p role="status" className="demo-note type-wide-caption my-4 rounded-[16px] px-16 py-12 text-left text-text-secondary">
                {notice}
              </p>
            ) : null}
            <dl className="flex flex-col">
              <div className="flex min-h-44 items-center justify-between">
                <dt className="type-wide-label text-text-secondary">Auto close</dt>
                <dd className="flex items-center gap-12">
                  {autoClose.takeProfit || autoClose.stopLoss ? (
                    <button
                      type="button"
                      onClick={() => setSettingAutoClose(true)}
                      aria-label={`${[autoClose.takeProfit && `TP ${price(autoClose.takeProfit)}`, autoClose.stopLoss && `SL ${price(autoClose.stopLoss)}`].filter(Boolean).join(" · ")}, edit auto close`}
                      className="type-wide-caption min-h-44 text-right text-text-primary underline-offset-4 hover:underline"
                    >
                      {[autoClose.takeProfit && `TP ${price(autoClose.takeProfit)}`, autoClose.stopLoss && `SL ${price(autoClose.stopLoss)}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(autoClose.takeProfit || autoClose.stopLoss)}
                    aria-label="Auto close"
                    onClick={() => (autoClose.takeProfit || autoClose.stopLoss ? setAutoClose({}) : setSettingAutoClose(true))}
                    className="flex h-44 items-center"
                  >
                    <span aria-hidden="true" className="demo-switch-track relative block h-[28px] w-[48px] rounded-full">
                      <span className="demo-switch-thumb absolute top-[2px] left-[2px] block size-24 rounded-full bg-text-primary" />
                    </span>
                  </button>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div data-banner-anchor className="demo-input-panel demo-keypad-panel sticky bottom-0 flex flex-col gap-24 px-16 pt-24 pb-24">
          {stale ? <p className="type-wide-caption -mb-12 text-center text-text-secondary">{TRADING_PAUSED}</p> : null}
          {aboveAvailable && !limitPassed ? (
            <PrimaryButton onClick={onAddFunds}>Add funds</PrimaryButton>
          ) : (
            <PrimaryButton disabled={state.type !== "valid" || stale || duplicate === "blocked"} onClick={openReview}>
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
        onChange={setDraftLeverage}
        onDone={(next) => {
          setLeverage(next);
          onLeverageChosen(next);
        }}
        onClose={() => {
          setDraftLeverage(undefined);
          setChoosingLeverage(false);
        }}
      />
      <AutoCloseSheet
        open={settingAutoClose}
        isLimit={isLimit}
        current={autoClose}
        basis={{
          direction,
          referencePrice: reference,
          leverage: shownLeverage,
          liquidationPrice: basisPreview?.liquidationPrice ?? reference,
          size: figures.size.isZero() ? undefined : figures.size,
        }}
        onSet={(next) => {
          setAutoClose(next);
          setSettingAutoClose(false);
        }}
        onClose={() => setSettingAutoClose(false)}
      />
      <ReviewSheet
        open={reviewing}
        market={market}
        preview={preview}
        problem={limitProblem ?? (state.type === "invalid" ? note?.text : undefined)}
        refusal={limitPassed?.said}
        unaffordable={aboveAvailable}
        answer={answer}
        onAnswered={onAnswered}
        onOpened={onOpened}
        onDone={onDone}
        ended={ended}
        onView={onView}
        stale={stale}
        secondPosition={secondPosition}
        onUnknown={onUnknown}
        onLeft={onLeft}
        resolutions={resolutions}
        onClose={() => {
          setReviewing(false);
          setLimitReviewed(undefined);
          onReviewClosed?.();
        }}
      />
    </div>
  );
}

/**
 * Segmented / Side: Long or Short at the top of the ticket, normal width,
 * a radio group with arrow keys; the selection follows focus. No direction colour: the word carries the side.
 */
function SidePicker({ side, onChange }: { readonly side: Direction; readonly onChange: (side: Direction) => void }) {
  const sides: readonly Direction[] = ["long", "short"];
  function onKey(event: KeyboardEvent<HTMLElement>) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const next = side === "long" ? "short" : "long";
    onChange(next);
    const target = event.currentTarget.querySelector<HTMLButtonElement>(`[data-side="${next}"]`);
    target?.focus();
  }
  return (
    <div role="radiogroup" aria-label="Side" onKeyDown={onKey} className="demo-side-track flex h-40 items-center rounded-full p-4">
      {sides.map((value) => {
        const selected = value === side;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            data-side={value}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(value)}
            className={`type-body-strong relative h-32 flex-1 rounded-full before:absolute before:inset-x-0 before:-inset-y-[6px] before:content-[''] ${
              selected ? "bg-surface-glass-strong text-brand-accent-soft" : "text-text-secondary"
            }`}
          >
            {value === "long" ? "Long" : "Short"}
          </button>
        );
      })}
    </div>
  );
}
