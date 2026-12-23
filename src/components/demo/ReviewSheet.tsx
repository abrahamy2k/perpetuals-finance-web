"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import { useEffect, useReducer, useRef, useState } from "react";
import { dollars, liquidationPrice, price, riskPercent } from "@/core/format";
import { riskWord } from "@/core/leverage";
import type { LiveMarket } from "@/core/live";
import { openTimeline } from "@/core/openMoment";
import type { OrderFlowEvent, OrderFlowState, OrderOutcome } from "@/core/orderFlow";
import { reduceOrderFlow } from "@/core/orderFlow";
import type { VenueAnswer } from "@/core/orderAnswer";
import type { PendingOutcome } from "@/core/pending";
import type { OrderPreview } from "@/core/ticket";
import { fillAt } from "@/core/ticket";
import { CoinMark } from "./CoinMark";
import { Glyph } from "./Glyph";
import { DistanceCard, DistanceReading } from "./DistanceMeter";
import { HoldButton } from "./HoldButton";
import { useReduceMotion } from "./motion";
import { InlineNote, PrimaryButton, SheetDialog, SheetHeader, StaleWrites, useSending } from "./Sheet";
import { hush } from "./sheetStack";
import { useAnswer } from "./useAnswer";

const ANSWER_MS = 1200;
const LOOKUP_MS = 3000;
const NOT_SENT = "Not sent. Nothing was charged. Check your connection.";
/** The result's ground is in (`demo-open-ground`, 120 ms, and a frame to spare): the sheet under it can go. */
const COVERED_MS = 160;

export interface ReviewSheetProps {
  readonly open: boolean;
  readonly market: LiveMarket;
  /** The ticket's preview at the latest price. The sheet keeps what was reviewed until a move asks for new figures. */
  readonly preview: OrderPreview | undefined;
  /** The answer to the next confirm. A retry always fills. */
  readonly answer: VenueAnswer;
  readonly onAnswered: (answer: VenueAnswer) => void;
  readonly onOpened: (outcome: OrderOutcome) => void;
  readonly onDone: (outcome: OrderOutcome) => void;
  readonly onView: (outcome: OrderOutcome) => void;
  /** The market is Stale: the sheet keeps its figures and its write is disabled. */
  readonly stale?: boolean | undefined;
  /** "This opens a second SOL long.", repeated above the button. */
  readonly secondPosition?: string | undefined;
  /** Why the ticket can no longer be sent, if the price made it invalid while it was under review. */
  readonly problem?: string | undefined;
  /** The part of it that says why the venue refuses the order: the market is already past its limit price. */
  readonly refusal?: string | undefined;
  /** Available no longer covers the order: not even one with no answer can be on its way. */
  readonly unaffordable?: boolean | undefined;
  /**
   * An order with no answer becomes a pending write in the account. Returns its
   * client order ID. Without it, the sheet finds the order by itself a moment later.
   */
  readonly onUnknown?: ((preview: OrderPreview) => string) | undefined;
  /** The sheet went away while the order was on its way: the account finishes it. */
  readonly onLeft?: ((preview: OrderPreview) => void) | undefined;
  /** How each pending write stands, by client order ID: Review shows the outcome of its own if it is still open. */
  readonly resolutions?: ReadonlyMap<string, PendingOutcome | "stillChecking"> | undefined;
  readonly onClose: () => void;
}

/** Review: the order's figures before it is sent, then its result. */
export function ReviewSheet(props: ReviewSheetProps) {
  const outcome = useRef<OrderOutcome | undefined>(undefined);
  // On the result Escape and Back are Done: they never return to a ticket ready to send the same order.
  const leave = () => (outcome.current ? props.onDone(outcome.current) : props.onClose());
  const onResult = (result: OrderOutcome) => {
    outcome.current = result;
  };
  return (
    <SheetDialog open={props.open} labelledBy="review-title" onClose={leave}>
      {props.preview ? <ReviewFlow {...props} onResult={onResult} preview={props.preview} /> : null}
    </SheetDialog>
  );
}

function ReviewFlow({
  market,
  preview,
  answer,
  onAnswered,
  onOpened,
  onDone,
  onView,
  onClose,
  stale = false,
  secondPosition,
  problem,
  refusal,
  unaffordable = false,
  onUnknown,
  onLeft,
  resolutions,
  onResult,
}: ReviewSheetProps & { readonly preview: OrderPreview; readonly onResult: (outcome: OrderOutcome) => void }) {
  const [state, dispatch] = useReducer(
    (current: OrderFlowState, event: OrderFlowEvent) => reduceOrderFlow(current, event),
    preview,
    (first): OrderFlowState => ({ type: "reviewing", preview: first }),
  );
  const answered = useRef(false);
  // The pending write this sheet created, when the answer did not come.
  const pending = useRef<string | undefined>(undefined);
  // Read when the account's resolutions change, which re-renders the sheet.
  // eslint-disable-next-line react-hooks/refs
  const resolution = pending.current ? resolutions?.get(pending.current) : undefined;
  const notSent = resolution === "notSent";

  // The market and the ticket behind this sheet as they are when the answer comes.
  const latest = useRef({ problem, unaffordable, market });
  useEffect(() => {
    latest.current = { problem, unaffordable, market };
  });
  const [refused, setRefused] = useState(false);

  // What a press landed on. While it lasts the figures stand still; if they had to change, it no longer counts.
  const [pressedOn, setPressedOn] = useState<OrderFlowState | undefined>(undefined);
  const pressing = pressedOn === state;
  const onPressing = (down: boolean) => setPressedOn(down ? state : undefined);
  const pressed = (type: "confirm" | "retry" | "acceptNewPrice", held = false) => dispatch({ type, held, on: pressedOn ?? state });

  // Each new price goes to the flow; it decides whether the move asks for new figures (0.50% or a state change).
  // So does the price of now at each step, which may have moved while the answer was on its way, or during a press.
  useEffect(() => {
    dispatch({ type: "priceUpdated", preview, pressing });
  }, [preview, state.type, pressing]);

  useAnswer(
    state.type === "submitting",
    ANSWER_MS,
    () => {
      if (state.type !== "submitting") return;
        const venue = answered.current ? "filled" : answer;
        const now = latest.current;
        // With no answer the order is on its way at the price it was sent at, whatever the price has done since.
        const stopped = venue === "unknown" ? now.unaffordable : now.problem !== undefined;
        const fill = venue === "filled" && !stopped ? fillAt(state.preview, state.limitPrice, now.market.price, now.market.rules) : undefined;
        const next: VenueAnswer = stopped || (venue === "filled" && !fill) ? "rejected" : venue;
        setRefused(stopped);
        answered.current = true;
        onAnswered(next);
        dispatch(next === "filled" ? { type: "filled", preview: fill } : { type: next === "unknown" ? "timedOut" : next });
    },
    () => state.type === "submitting" && onLeft?.(state.preview),
  );
  const leaveSheet = useSending(state.type === "submitting", onClose);

  useEffect(() => {
    if (state.type === "submitting") {
      // A new try is a new order: the one that did not go through no longer speaks for it.
      pending.current = undefined;
      return undefined;
    }
    if (state.type === "unknown" && onUnknown) {
      if (!pending.current) pending.current = onUnknown(state.preview);
      return undefined;
    }
    if (state.type === "unknown") {
      const timer = window.setTimeout(() => dispatch({ type: "found" }), LOOKUP_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
    // Only a change of step starts a timer; the answer is read once per confirm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.type]);

  // The account resolved this sheet's pending order while it is open: show the outcome here, no banner.
  useEffect(() => {
    if (!resolution) return;
    if (resolution === "filled") dispatch({ type: "found" });
    else if (resolution === "stillChecking") dispatch({ type: "lookupExpired" });
    else dispatch({ type: "absent" });
  }, [resolution]);

  const completed = state.type === "completed" ? state.outcome : undefined;
  const reduce = useReduceMotion();
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    if (!completed) return undefined;
    const timer = window.setTimeout(() => setCovered(true), reduce ? 0 : COVERED_MS);
    return () => window.clearTimeout(timer);
  }, [completed, reduce]);
  useEffect(() => {
    if (completed) onResult(completed);
    // A pending order that filled is already in the account: the result only shows it.
    if (completed && !(pending.current && completed.type !== "positionOpened")) onOpened(completed);
    // Reported once, when the order completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completed]);

  if (state.type === "editing") return null;
  const result =
    completed?.type === "limitOrderPlaced" ? (
      <Placed outcome={completed} onDone={() => onDone(completed)} />
    ) : completed ? (
      <Result outcome={completed} onDone={() => onDone(completed)} onView={() => onView(completed)} />
    ) : null;
  if (completed?.type === "limitOrderPlaced") return result;

  // When a position opens the sheet stays where it was, inert, until the result's ground has covered it: the
  // ticket behind is never shown bare between the two.
  const held = state.type === "completed";
  const shown = state.type === "completed" ? state.outcome.preview : state.type === "priceMoved" ? state.current : state.preview;
  const side = shown.direction === "long" ? "long" : "short";
  const margin = dollars(shown.margin).replace(/\.00$/, "");
  const move = state.type === "priceMoved";
  const limit = shown.kind.type === "limit";
  const busy = held || state.type === "submitting" || state.type === "unknown" || state.type === "stillChecking";

  let note: string | undefined;
  if (move) {
    note = `${market.baseAsset} moved to ${price(state.current.entryPrice)}. Liquidation now at ${liquidationPrice(state.current.liquidationPrice, side)}.`;
  // eslint-disable-next-line react-hooks/refs
  } else if (state.type === "rejected" && pending.current) {
    note = notSent ? NOT_SENT : "Not placed. Nothing was charged.";
  } else if (state.type === "rejected" && refused) {
    note = refusal ? `Not placed. Nothing was charged. ${refusal}` : "Not placed. Nothing was charged.";
  } else if (state.type === "rejected") {
    note = `Not placed. Nothing was charged. ${market.baseAsset} moved more than 0.5%.`;
  } else if (state.type === "notSent") {
    note = NOT_SENT;
  } else if (state.type === "unknown") {
    note = "No answer yet. It may have opened. Follow it in Positions.";
  } else if (state.type === "stillChecking") {
    note = "Still checking. Do not place it again.";
  }

  const write = state.type === "rejected" || state.type === "notSent" ? "retry" : "confirm";
  let button: { label: string; onClick: () => void; disabled: boolean };
  if (move) button = { label: "Accept new price", onClick: () => pressed("acceptNewPrice"), disabled: false };
  else if (write === "retry") button = { label: "Try again", onClick: () => pressed(write), disabled: false };
  else if (state.type === "submitting" || held)
    button = { label: limit ? `Placing limit ${side}…` : `Opening ${side}…`, onClick: () => undefined, disabled: true };
  else if (busy) button = { label: "Checking…", onClick: () => undefined, disabled: true };
  else
    button = {
      label: limit ? `Place limit ${side} · ${margin}` : `Open ${side} · ${margin}`,
      onClick: () => pressed(write),
      disabled: false,
    };

  // Only before the order is sent: once it is, its own margin leaves available, and the ticket behind this
  // sheet may no longer afford the same order again. That says nothing about the order in flight.
  const blocked = busy ? undefined : problem;
  // What sends an order that opens in Danger is held, not tapped; a second try too, by the figures it will go out on.
  // Accepting new figures sends nothing, so it is a tap.
  const danger = shown.assessment.state === "danger";
  const what = `${limit ? `limit ${side}` : side} · ${margin}`;

  return (
    <div
      className={held ? "relative h-full overflow-hidden" : "flex min-h-full flex-col justify-end"}
      onClick={(event) => !held && event.target === event.currentTarget && leaveSheet()}
    >
      {covered ? null : (
        <div key="sheet" inert={held} aria-hidden={held || undefined} className={held ? "absolute inset-x-0 bottom-0" : undefined}>
          <section className="demo-sheet demo-glass-card mx-auto mb-8 flex w-[calc(100%-16px)] max-w-[386px] flex-col gap-16 rounded-[38px] px-16 pt-16 pb-24">
            <SheetHeader id={held ? "review-title-before" : "review-title"} title="Review order" onClose={leaveSheet} sending={state.type === "submitting"} />
            <div className="flex items-center justify-between pt-8">
              <span className="flex items-center gap-12">
                <CoinMark mark={market.mark} size={32} />
                <span className="flex flex-col">
                  <span className="type-wide-caption text-text-secondary">{market.symbol}</span>
                  <span className="type-wide-ticker text-text-primary">{side === "long" ? "Long" : "Short"}</span>
                </span>
              </span>
              <span className="type-wide-balance text-text-primary">{margin}</span>
            </div>
            <dl className="flex flex-col gap-12 border-b border-border-subtle pb-16">
              <Row term="Leverage" detail={`${shown.leverage}X`} />
              <Row term="Size" detail={dollars(shown.size)} />
              <Row term="Fee" detail={dollars(shown.fee)} />
            </dl>
            <DistanceCard
              distance={shown.distanceToLiquidation}
              state={shown.assessment.state}
              liquidation={shown.liquidationPrice}
              direction={shown.direction}
              header={{ label: shown.kind.type === "limit" ? "Limit price" : `${market.symbol} price`, value: price(shown.entryPrice) }}
            />
            {shown.autoClose.takeProfit || shown.autoClose.stopLoss ? (
              <dl className="flex flex-col gap-12">
                {shown.autoClose.takeProfit ? <Row term="Take profit" detail={price(shown.autoClose.takeProfit)} /> : null}
                {shown.autoClose.stopLoss ? <Row term="Stop loss" detail={price(shown.autoClose.stopLoss)} /> : null}
              </dl>
            ) : null}
            {note ? <InlineNote>{note}</InlineNote> : null}
            {blocked && !(refused && refusal && state.type === "rejected") ? <InlineNote>{blocked}</InlineNote> : null}
            {secondPosition && !note && !blocked ? <InlineNote>{secondPosition}</InlineNote> : null}
            <p className="type-wide-caption text-text-primary">
              You can lose your full {dollars(shown.margin)} margin on this position, quickly. Prices and funding change all the time.
            </p>
            {stale && !busy ? <StaleWrites /> : null}
            {danger && !move && !busy ? (
              <HoldButton
                order={state}
                label={write === "retry" ? "Hold to try again" : `Hold to ${limit ? "place" : "open"} ${what}`}
                confirmLabel={`Confirm: ${limit ? "place" : "open"} ${what}`}
                disabled={blocked !== undefined || stale}
                onConfirm={() => pressed(write, true)}
                onPressing={onPressing}
              />
            ) : (
              <PrimaryButton
                held={danger && state.type === "submitting"}
                disabled={button.disabled || blocked !== undefined || (stale && !busy)}
                busy={busy}
                onClick={button.onClick}
                onPressing={onPressing}
              >
                {button.label}
              </PrimaryButton>
            )}
          </section>
        </div>
      )}
      {result ? <div key="result" className="absolute inset-0">{result}</div> : null}
    </div>
  );
}

function Row({ term, detail }: { readonly term: string; readonly detail: string }) {
  return (
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className="type-wide-label text-right text-text-primary">{detail}</dd>
    </div>
  );
}

/**
 * The result. A position that opened shows its distance first, drawn once by the Distance meter: the
 * scale is still, the fill and the marker travel to the distance, and the figure is shown once, final, when the
 * marker rests. The buttons work from the first frame; a tap ends the draw. A placed limit has opened nothing, so
 * no meter is drawn and the screen says when it opens.
 */
function Result({ outcome, onDone, onView }: { readonly outcome: OrderOutcome; readonly onDone: () => void; readonly onView: () => void }) {
  const { preview } = outcome;
  const side = preview.direction === "long" ? "Long" : "Short";
  const base = preview.marketSymbol.replace(/-USD$/, "");
  const reduce = useReduceMotion();
  const screen = useRef<HTMLElement>(null);

  const state = preview.assessment.state;
  const born = reduce ? undefined : openTimeline(preview.distanceToLiquidation);
  const timing = born ? ({ "--open-land": `${born.landAtMs}ms`, "--open-follow": `${born.followAtMs}ms` } as CSSProperties) : undefined;
  // News waits for the drawing, and no longer.
  const drawing = born?.endMs ?? 0;
  useEffect(() => {
    if (drawing === 0) return undefined;
    const release = hush();
    const timer = window.setTimeout(release, drawing);
    return () => {
      window.clearTimeout(timer);
      release();
    };
  }, [drawing]);
  /** The draw ends where it is final, then the screen leaves: what travels is always the final reading. */
  const leave = (go: () => void) => {
    for (const animation of screen.current?.getAnimations?.({ subtree: true }) ?? []) animation.finish();
    go();
  };
  return (
    <section
      ref={screen}
      data-opened={state}
      style={timing}
      className="demo-outcome relative isolate mx-auto flex h-full w-full max-w-[402px] flex-col overflow-hidden px-16 pb-32"
    >
      {/*
        The ground comes first and fast, what stands on it a little slower: the sheet under it is covered before
        the result can be read through it. Full screens stand on the grain field (bg1), as Home does.
      */}
      <div aria-hidden="true" className="demo-open-ground pointer-events-none absolute inset-0 -z-10 bg-bg-canvas">
        <div className="demo-field absolute inset-x-0 top-0 h-[650px]">
          <Image src="/app/bg-home-top.png" alt="" width={402} height={650} className="absolute top-0 left-0 w-full" />
        </div>
      </div>
      <div className="demo-open-content flex flex-1 flex-col justify-center gap-32">
        <h2 id="review-title" className="type-brand-button text-center text-text-primary">
          {outcome.type === "openedAfterDelay" ? `${side} ${base} opened after a delay` : `${side} ${base} opened`}
        </h2>
        {/* The reading stands where Position detail's card holds it, so View position moves it and changes nothing in it. */}
        <div className="px-[17px]">
          <p className="sr-only">
            {riskPercent(preview.distanceToLiquidation)} to liquidation, {riskWord(state)}
          </p>
          <div aria-hidden="true">
            <DistanceReading
              distance={preview.distanceToLiquidation}
              assessment={preview.assessment}
              liquidation={preview.liquidationPrice}
              direction={preview.direction}
              entryGap={preview.distanceToLiquidation}
              reason={preview.assessment.reason === "distanceUnder2" ? "Under 2% from liquidation." : undefined}
              born={born}
            />
          </div>
        </div>
        <dl className={`flex flex-col gap-16 border-t border-border-subtle px-[17px] pt-24 ${born ? "demo-open-follow" : ""}`}>
          <Row term="Size" detail={dollars(preview.size)} />
          <Row term="Margin" detail={dollars(preview.margin)} />
          <Row term="Entry price" detail={price(preview.entryPrice)} />
          <Row term="Fee" detail={dollars(preview.fee)} />
        </dl>
      </div>
      <div className="demo-open-content flex gap-12">
        <button type="button" onClick={() => leave(onDone)} className="demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary">
          Done
        </button>
        <button
          type="button"
          onClick={() => leave(onView)}
          className="type-brand-button h-[50px] flex-1 rounded-full bg-fill-primary text-text-primary hover:bg-fill-primary-pressed"
        >
          View position
        </button>
      </div>
    </section>
  );
}

/** A limit order placed: nothing has opened yet. The calm receipt, and when it opens. Done goes to its row. */
function Placed({ outcome, onDone }: { readonly outcome: OrderOutcome; readonly onDone: () => void }) {
  const { preview } = outcome;
  const side = preview.direction === "long" ? "Long" : "Short";
  const base = preview.marketSymbol.replace(/-USD$/, "");
  return (
    <section className="demo-outcome relative isolate mx-auto flex h-full w-full max-w-[402px] flex-col overflow-hidden bg-bg-canvas px-16 pb-32">
      <div aria-hidden="true" className="demo-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[650px]">
        <Image src="/app/bg-home-top.png" alt="" width={402} height={650} className="absolute top-0 left-0 w-full" />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
        <span className="mb-8 flex size-[52px] items-center justify-center rounded-full bg-surface-glass text-brand-accent-soft">
          <Glyph icon="/app/icons/ui/check.svg" size={24} />
        </span>
        <h2 id="review-title" className="type-brand-button text-text-primary">
          Limit {side.toLowerCase()} placed
        </h2>
        <p className="type-wide-caption text-text-secondary">
          Opens if {base} reaches {price(preview.entryPrice)}
        </p>
        <p className="type-wide-label mt-8 text-text-secondary">Size</p>
        <p className="type-wide-balance text-text-primary">{dollars(preview.size)}</p>
        <dl className="mt-24 flex w-full flex-col gap-16">
          <Row term="Margin" detail={dollars(preview.margin)} />
          <Row term="Limit price" detail={price(preview.entryPrice)} />
          <Row term="Fee at the fill" detail={dollars(preview.fee)} />
          <Row term="Liquidation price" detail={liquidationPrice(preview.liquidationPrice, preview.direction)} />
          {/* One phrase, as the ticket says it. */}
          <div className="flex items-center justify-end">
            <dt className="sr-only">Distance</dt>
            <dd className="type-wide-label text-right text-text-primary">
              {riskPercent(preview.distanceToLiquidation)} to liquidation from {price(preview.entryPrice)}
            </dd>
          </div>
        </dl>
      </div>
      <div className="flex gap-12">
        <button type="button" onClick={onDone} className="demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary">
          Done
        </button>
      </div>
    </section>
  );
}
