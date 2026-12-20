"use client";

import { useEffect, useReducer, useRef } from "react";
import { dollars, liquidationPrice, price, riskPercent } from "@/core/format";
import { riskWord } from "@/core/leverage";
import type { LiveMarket } from "@/core/live";
import type { OrderFlowEvent, OrderFlowState, OrderOutcome } from "@/core/orderFlow";
import { reduceOrderFlow } from "@/core/orderFlow";
import { meterPosition } from "@/core/risk";
import type { VenueAnswer } from "@/core/orderAnswer";
import type { OrderPreview } from "@/core/ticket";
import { CoinMark } from "./CoinMark";
import { Glyph } from "./Glyph";
import { DangerGlyph, InlineNote, PrimaryButton, SheetDialog, SheetHeader } from "./Sheet";

const ANSWER_MS = 1200;
const LOOKUP_MS = 3000;

export interface ReviewSheetProps {
  readonly open: boolean;
  readonly market: LiveMarket;
  /** The ticket's preview at the latest price. The sheet keeps what was reviewed until a move asks for new figures. */
  readonly preview: OrderPreview | undefined;
  /** The answer to the next confirm. A retry always fills. */
  readonly answer: VenueAnswer;
  readonly onAnswered: (answer: VenueAnswer) => void;
  readonly onOpened: (outcome: OrderOutcome) => void;
  readonly onDone: () => void;
  readonly onClose: () => void;
}

/** T4 Review (Figma Trade / Review, 1495:2372 and the review states) and T5 result (1528:4348). */
export function ReviewSheet(props: ReviewSheetProps) {
  return (
    <SheetDialog open={props.open} labelledBy="review-title" onClose={props.onClose}>
      {props.preview ? <ReviewFlow {...props} preview={props.preview} /> : null}
    </SheetDialog>
  );
}

function ReviewFlow({ market, preview, answer, onAnswered, onOpened, onDone, onClose }: ReviewSheetProps & { readonly preview: OrderPreview }) {
  const [state, dispatch] = useReducer(
    (current: OrderFlowState, event: OrderFlowEvent) => reduceOrderFlow(current, event),
    preview,
    (first): OrderFlowState => ({ type: "reviewing", preview: first }),
  );
  const answered = useRef(false);

  // Each new price goes to the flow; it decides whether the move asks for new figures (0.10% or a state change).
  useEffect(() => {
    dispatch({ type: "priceUpdated", preview });
  }, [preview]);

  useEffect(() => {
    if (state.type === "submitting") {
      const timer = window.setTimeout(() => {
        const next: VenueAnswer = answered.current ? "filled" : answer;
        answered.current = true;
        onAnswered(next);
        dispatch({ type: next === "filled" ? "filled" : next === "unknown" ? "timedOut" : next });
      }, ANSWER_MS);
      return () => window.clearTimeout(timer);
    }
    if (state.type === "unknown") {
      const timer = window.setTimeout(() => dispatch({ type: "found" }), LOOKUP_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
    // Only a change of step starts a timer; the answer is read once per confirm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.type]);

  const completed = state.type === "completed" ? state.outcome : undefined;
  useEffect(() => {
    if (completed) onOpened(completed);
    // Reported once, when the order completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completed]);

  if (completed) return <Result outcome={completed} onDone={onDone} />;
  if (state.type === "editing" || state.type === "completed") return null;

  const shown = state.type === "priceMoved" ? state.current : state.preview;
  const side = shown.direction === "long" ? "long" : "short";
  const margin = dollars(shown.margin).replace(/\.00$/, "");
  const move = state.type === "priceMoved";
  const limit = shown.kind.type === "limit";
  const busy = state.type === "submitting" || state.type === "unknown" || state.type === "stillChecking";

  let note: string | undefined;
  if (move) {
    note = `${market.baseAsset} moved to ${price(state.current.entryPrice)} while you were reviewing. Your liquidation price is now ${liquidationPrice(state.current.liquidationPrice, side)}.`;
  } else if (state.type === "rejected") {
    note = `Not placed. Nothing was charged. ${market.baseAsset} moved more than 0.5% before it filled.`;
  } else if (state.type === "notSent") {
    note = "Order not sent. Nothing was charged. Check your connection.";
  } else if (state.type === "unknown") {
    note = "We could not confirm this order. It may have opened. Checking your positions.";
  } else if (state.type === "stillChecking") {
    note = "Still checking. Do not place it again until this clears.";
  }

  let button: { label: string; onClick: () => void; disabled: boolean };
  if (move) button = { label: "Accept new price", onClick: () => dispatch({ type: "acceptNewPrice" }), disabled: false };
  else if (state.type === "rejected" || state.type === "notSent") button = { label: "Try again", onClick: () => dispatch({ type: "retry" }), disabled: false };
  else if (state.type === "submitting")
    button = { label: limit ? `Placing limit ${side}…` : `Opening ${side}…`, onClick: () => undefined, disabled: true };
  else if (busy) button = { label: "Checking…", onClick: () => undefined, disabled: true };
  else
    button = {
      label: limit ? `Place limit ${side} · ${margin}` : `Open ${side} · ${margin}`,
      onClick: () => dispatch({ type: "confirm" }),
      disabled: false,
    };

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="demo-sheet demo-glass-card mx-auto mb-8 flex w-[calc(100%-16px)] max-w-[386px] flex-col gap-16 rounded-[38px] px-16 pt-16 pb-24">
        <SheetHeader id="review-title" title="Review order" onClose={onClose} />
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
        <DistanceCard market={market} preview={shown} />
        {shown.autoClose.takeProfit || shown.autoClose.stopLoss ? (
          <dl className="flex flex-col gap-12">
            {shown.autoClose.takeProfit ? <Row term="Take profit" detail={price(shown.autoClose.takeProfit)} /> : null}
            {shown.autoClose.stopLoss ? <Row term="Stop loss" detail={price(shown.autoClose.stopLoss)} /> : null}
          </dl>
        ) : null}
        {note ? <InlineNote>{note}</InlineNote> : null}
        <p className="type-wide-caption text-text-primary">
          You can lose your full {dollars(shown.margin)} margin on this position, quickly. Prices and funding change all the time.
        </p>
        <PrimaryButton disabled={button.disabled} busy={busy} onClick={button.onClick}>
          {button.label}
        </PrimaryButton>
        {state.type === "unknown" || state.type === "stillChecking" ? (
          <p className="type-wide-caption -mt-8 text-center text-text-secondary">You can close this. Checking continues in Positions.</p>
        ) : null}
      </section>
    </div>
  );
}

/** Distance meter Full on an opaque raised card: the price, state, distance, track and liquidation price. */
function DistanceCard({ market, preview }: { readonly market: LiveMarket; readonly preview: OrderPreview }) {
  const state = preview.assessment.state;
  const danger = state === "danger";
  const fraction = meterPosition(preview.distanceToLiquidation).fraction.toNumber();
  return (
    <div className="flex flex-col gap-8 rounded-[16px] bg-bg-raised px-16 py-12">
      <div className="flex items-center justify-between">
        <span className="type-wide-label text-text-secondary">{preview.kind.type === "limit" ? "Limit price" : `${market.symbol} price`}</span>
        <span className="type-wide-label text-text-primary">{price(preview.entryPrice)}</span>
      </div>
      <div className="flex items-center justify-between">
        <span className={`type-body-strong flex items-center gap-6 ${danger ? "text-risk-danger" : "text-text-secondary"}`}>
          {danger ? <DangerGlyph /> : null}
          {riskWord(state)}
        </span>
        <span className="flex items-baseline gap-8">
          <span className="text-[20px] leading-[24px] tabular-nums">{riskPercent(preview.distanceToLiquidation)}</span>
          <span className="type-body-default text-text-secondary">to liquidation</span>
        </span>
      </div>
      <div className="relative h-20" aria-hidden="true">
        <i className="absolute inset-x-0 top-[9.5px] h-px bg-risk-track" />
        <i className="absolute top-[7px] left-[10%] h-6 w-px bg-risk-tick" />
        <i className="absolute top-[7px] left-[25%] h-6 w-px bg-risk-tick" />
        <i
          className="absolute top-[9.5px] right-0 left-[2px] h-px origin-left"
          style={{ transform: `scaleX(${fraction})`, backgroundColor: danger ? "var(--color-risk-danger)" : "var(--color-text-secondary)" }}
        />
        <i className={`absolute left-0 w-[2px] bg-text-primary ${danger ? "top-0 h-20" : "top-[3px] h-[14px]"}`} />
        <i
          className="absolute top-[7px] -ml-[3px] size-6 rounded-full bg-text-primary shadow-[0_0_0_2px_var(--color-bg-raised)]"
          style={{ left: `calc(2px + (100% - 2px) * ${fraction})` }}
        />
      </div>
      <p className="type-body-default text-text-secondary">Liquidation at {liquidationPrice(preview.liquidationPrice, preview.direction)}</p>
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

/** T5: the order's real figures. Positions is not built in this increment, so Done is the one way on. */
function Result({ outcome, onDone }: { readonly outcome: OrderOutcome; readonly onDone: () => void }) {
  const { preview } = outcome;
  const side = preview.direction === "long" ? "Long" : "Short";
  const base = preview.marketSymbol.replace(/-USD$/, "");
  const title =
    outcome.type === "limitOrderPlaced"
      ? `Limit ${side.toLowerCase()} placed`
      : outcome.type === "openedAfterDelay"
        ? `${side} ${base} opened after a delay`
        : `${side} ${base} opened`;
  const below = preview.direction === "long" ? "below" : "above";
  return (
    <section className="demo-outcome mx-auto flex h-full w-full max-w-[402px] flex-col bg-bg-canvas px-16 pb-32">
      <div className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
        <span className="mb-8 flex size-[52px] items-center justify-center rounded-full bg-surface-glass text-brand-accent-soft">
          <Glyph icon="/app/icons/ui/check.svg" size={24} />
        </span>
        <h2 id="review-title" className="type-brand-button text-text-primary">
          {title}
        </h2>
        {outcome.type === "limitOrderPlaced" ? (
          <p className="type-wide-caption text-text-secondary">
            Opens if {base} reaches {price(preview.entryPrice)}
          </p>
        ) : null}
        <p className="type-wide-label mt-8 text-text-secondary">Size</p>
        <p className="type-wide-balance text-text-primary">{dollars(preview.size)}</p>
        <dl className="mt-24 flex w-full flex-col gap-16">
          <Row term="Margin" detail={dollars(preview.margin)} />
          <Row term={outcome.type === "limitOrderPlaced" ? "Limit price" : "Entry price"} detail={price(preview.entryPrice)} />
          <Row term={outcome.type === "limitOrderPlaced" ? "Fee at the fill" : "Fee"} detail={dollars(preview.fee)} />
          <Row term="Liquidation price" detail={liquidationPrice(preview.liquidationPrice, preview.direction)} />
          <Row
            term="To liquidation"
            detail={`${riskPercent(preview.distanceToLiquidation)} ${below}${outcome.type === "limitOrderPlaced" ? ` ${price(preview.entryPrice)}` : ""}`}
          />
        </dl>
      </div>
      <button type="button" onClick={onDone} className="demo-glass type-brand-button h-[50px] w-full rounded-full text-text-primary">
        Done
      </button>
    </section>
  );
}
