"use client";

import { useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountKey } from "@/core/amountInput";
import { closeButton } from "@/core/copy";
import type { Decimal } from "@/core/decimal";
import { ONE, ZERO, cents, exact } from "@/core/decimal";
import { dollars, fixed, liquidationPrice, signedDollars } from "@/core/format";
import type { WriteAnswer } from "@/core/orderAnswer";
import type { CloseEstimate, PositionSnapshot } from "@/core/position";
import { CLOSE_SHARES, canClose, closeEstimate } from "@/core/position";
import type { TradingRules } from "@/core/types";
import { Keypad } from "./Keypad";
import { InlineNote, PrimaryButton, SheetDialog, SheetHeader, StaleWrites, useSending, useStill } from "./Sheet";
import { useTyping } from "./useTyping";
import { useWrite } from "./useWrite";

/** What the sheet opens on. */
const HALF = exact("0.5");

export interface CloseSheetProps {
  readonly open: boolean;
  readonly snapshot: PositionSnapshot;
  readonly base: string;
  readonly rules: TradingRules;
  readonly answer: WriteAnswer;
  readonly onAnswered: () => void;
  readonly onClosed: (estimate: CloseEstimate) => void;
  /** No answer: the close becomes a pending write on the position. */
  readonly onUnknown?: ((estimate: CloseEstimate) => void) | undefined;
  /** The market is Stale: the sheet keeps its figures and its write is disabled. */
  readonly stale?: boolean | undefined;
  readonly onClose: () => void;
}

/** Close: a share by chip or a size on the keypad, the result after fees, then close. */
export function CloseSheet(props: CloseSheetProps) {
  // On its way out the sheet keeps the figures it was sent with: the position under it has already changed.
  const [sent, setSent] = useState(props.snapshot);
  if (props.open && sent !== props.snapshot) setSent(props.snapshot);
  return (
    <SheetDialog open={props.open} labelledBy="close-title" onClose={props.onClose}>
      <CloseBody {...props} snapshot={props.open ? props.snapshot : sent} />
    </SheetDialog>
  );
}

function CloseBody({ snapshot: latest, base, rules, answer, onAnswered, onClosed, onUnknown, onClose, stale = false }: CloseSheetProps) {
  const [pressing, setPressing] = useState(false);
  // Under a press the figures stand still. The close itself is settled at the price of its answer.
  const snapshot = useStill(latest, pressing);
  const size = snapshot.position.size;
  const margin = snapshot.position.margin;
  const [amount, setAmount] = useState(() => ({ ...AmountInput.amountInput(), text: fixed(cents(size.times(HALF)), 2, false) }));
  // A chip closes its share exactly; typing a size clears it. A size is shown, and typed, in cents: all of them is all of it.
  const [chip, setChip] = useState<Decimal | undefined>(HALF);
  const typed = AmountInput.value(amount) ?? ZERO;
  const whole = cents(size);
  const share = chip ?? (typed.greaterThanOrEqualTo(whole) ? ONE : typed.dividedBy(size));
  const overSize = chip === undefined && typed.greaterThan(whole);
  const tooSmallLeft = !overSize && typed.greaterThan(0) && !canClose(margin, share, rules);
  const valid = typed.greaterThan(0) && !overSize && !tooSmallLeft;
  const estimate = closeEstimate(snapshot, overSize ? ONE : share, rules);
  // The estimate is re-read when the close completes, so the result uses the mark at that moment.
  const write = useWrite(
    answer,
    () => {
      onClosed(closeEstimate(latest, share, rules));
      return true;
    },
    onAnswered,
    onUnknown ? () => onUnknown(closeEstimate(latest, share, rules)) : undefined,
  );
  const busy = write.phase === "submitting" || write.phase === "unknown";
  const leave = useSending(write.phase === "submitting", onClose);

  function type(change: (state: AmountInput.AmountInputState) => AmountInput.AmountInputState) {
    if (busy) return;
    setChip(undefined);
    setAmount(change);
    if (write.phase === "rejected") write.reset();
  }
  const press = (key: AmountKey) => type((current) => AmountInput.press(current, key).state);
  const root = useTyping<HTMLElement>(press, (text) => AmountInput.paste(amount, text).accepted && type((current) => AmountInput.paste(current, text).state));

  const smallestShare = CLOSE_SHARES.find((s) => canClose(margin, s, rules));
  const minimumNote =
    smallestShare && !smallestShare.equals(CLOSE_SHARES[0] ?? ONE)
      ? `Closing ${fixed((CLOSE_SHARES[0] ?? ONE).times(100), 0, false)}% leaves less than ${dollars(rules.minimumMargin)}.`
      : undefined;

  let note: string | undefined;
  if (write.phase === "rejected") note = `Not closed. Your position is unchanged. ${base} moved more than 0.5% before it filled.`;
  else if (write.phase === "unknown") note = "We could not confirm this close. It may have gone through. Checking your position.";
  else if (overSize) note = `You can close up to ${dollars(size)}, the whole position.`;
  else if (tooSmallLeft) note = `What stays open must keep at least ${dollars(rules.minimumMargin)} of margin. Close all of it or less.`;
  else if (minimumNote) note = minimumNote;

  // The one result after fees (gross minus both fees), as the history and the summary say it.
  const result = estimate.resultAfterFees;
  const resultText = signedDollars(result);

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && leave()}>
      <section
        ref={root}
        className="demo-sheet demo-glass-card mx-auto flex w-full max-w-[402px] flex-col gap-16 rounded-t-[38px] px-16 pt-16 pb-24"
      >
        <SheetHeader id="close-title" title="Close" onClose={leave} dismissLabel="Cancel" sending={write.phase === "submitting"} />
        <div className="flex flex-col items-center gap-4 pt-8">
          <output aria-live="polite" className="type-wide-balance text-text-primary">
            {AmountInput.isEmpty(amount) ? "$0" : AmountInput.display(amount)}
          </output>
          {/* One line, always here: what comes back, or the size that bounds the amount when it is not valid. */}
          <p className={valid ? "type-body-strong text-text-primary" : "type-wide-caption flex min-h-[22px] items-center text-text-secondary"}>
            {valid ? `Back to available ${dollars(estimate.returned)}` : `Of the ${dollars(size)} size`}
          </p>
        </div>
        <div role="group" aria-label="Share to close" className="flex justify-between gap-8">
          {CLOSE_SHARES.map((option) => {
            const allowed = canClose(margin, option, rules);
            const selected = option.equals(share);
            return (
              <button
                key={option.toString()}
                type="button"
                aria-pressed={selected}
                disabled={!allowed || busy}
                onClick={() => {
                  setChip(option);
                  setAmount((current) => ({ ...current, text: fixed(cents(size.times(option)), 2, false) }));
                }}
                className={`type-label-chip h-36 flex-1 rounded-full disabled:opacity-40 ${selected ? "bg-text-primary text-bg-canvas" : "demo-chip text-text-primary"}`}
              >
                {fixed(option.times(100), 0, false)}%
              </button>
            );
          })}
        </div>
        <dl className="flex flex-col gap-12 rounded-[16px] bg-bg-raised px-16 py-16">
          <Row term="Result after fees" detail={resultText} tone={result.isZero() ? undefined : result.isPositive() ? "gain" : "loss"} />
          <Row term="Fees, open and close" detail={dollars(estimate.feesInResult)} />
          {estimate.share.lessThan(1) ? <Row term="Left open" detail={`${dollars(estimate.remaining.margin)} margin`} /> : null}
          {estimate.share.lessThan(1) ? (
            <Row term="Liquidation price" detail={`${liquidationPrice(snapshot.liquidationPrice, snapshot.position.direction)}, unchanged`} />
          ) : null}
        </dl>
        {note ? <InlineNote>{note}</InlineNote> : null}
        {write.phase === "unknown" && onUnknown ? (
          <p className="type-wide-caption text-center text-text-secondary">You can close this. The position shows Pending until it clears.</p>
        ) : null}
        {stale && !busy ? <StaleWrites /> : null}
        {/* The action and its share, nothing else: the result is in the rows above. */}
        <PrimaryButton disabled={!valid || busy || stale} busy={busy} onClick={write.submit} onPressing={setPressing}>
          {write.phase === "submitting"
            ? "Closing…"
            : write.phase === "unknown"
              ? "Checking…"
              : write.phase === "rejected"
                ? "Try again"
                : valid
                  ? closeButton(share)
                  : "Close"}
        </PrimaryButton>
        <Keypad onPress={press} />
      </section>
    </div>
  );
}

function Row({ term, detail, tone }: { readonly term: string; readonly detail: string; readonly tone?: "gain" | "loss" | undefined }) {
  return (
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className={`type-wide-label text-right ${tone === "gain" ? "text-text-gain" : tone === "loss" ? "text-text-loss" : "text-text-primary"}`}>
        {detail}
      </dd>
    </div>
  );
}

