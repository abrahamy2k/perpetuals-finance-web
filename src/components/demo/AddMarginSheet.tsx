"use client";

import type { KeyboardEvent } from "react";
import { useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountKey } from "@/core/amountInput";
import type { Decimal } from "@/core/decimal";
import { dollars, effectiveLeverage, liquidationPrice, riskPercent } from "@/core/format";
import { riskWord } from "@/core/leverage";
import type { WriteAnswer } from "@/core/orderAnswer";
import type { PositionSnapshot } from "@/core/position";
import { addMargin } from "@/core/position";
import type { TradingRules } from "@/core/types";
import { MeterTrack, StateWord } from "./DistanceMeter";
import { Keypad, keypadKeyFromEvent } from "./Keypad";
import { InlineNote, PrimaryButton, SheetDialog, SheetHeader, StaleWrites } from "./Sheet";
import { useWrite } from "./useWrite";

export interface AddMarginSheetProps {
  readonly open: boolean;
  readonly snapshot: PositionSnapshot;
  readonly available: Decimal;
  readonly rules: TradingRules;
  readonly answer: WriteAnswer;
  readonly onAnswered: () => void;
  readonly onAdded: (amount: Decimal) => void;
  /** The market is Stale: the sheet keeps its figures and its write is disabled (live-data.md §7). */
  readonly stale?: boolean | undefined;
  readonly onClose: () => void;
}

/** P4 Add margin (Figma 1508:3257): the amount, then before and after on one track; the liquidation price moves away. */
export function AddMarginSheet(props: AddMarginSheetProps) {
  return (
    <SheetDialog open={props.open} labelledBy="add-margin-title" onClose={props.onClose}>
      <AddMarginBody {...props} />
    </SheetDialog>
  );
}

function AddMarginBody({ snapshot, available, rules, answer, onAnswered, onAdded, onClose, stale = false }: AddMarginSheetProps) {
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  const typed = AmountInput.value(amount);
  const state = typed === undefined ? ({ type: "empty" } as const) : addMargin(snapshot.position, typed, available, snapshot.markPrice, rules);
  const write = useWrite(answer, () => typed && onAdded(typed), onAnswered);
  const busy = write.phase === "submitting" || write.phase === "unknown";
  const direction = snapshot.position.direction;
  const label = AmountInput.isEmpty(amount) ? "$0" : AmountInput.display(amount);

  function press(key: AmountKey) {
    setAmount((current) => AmountInput.press(current, key).state);
    if (write.phase === "rejected") write.reset();
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const key = keypadKeyFromEvent(event);
    if (!key || busy) return;
    event.preventDefault();
    press(key);
  }

  let note: string | undefined;
  if (state.type !== "empty") {
    const above = state.issues.find((issue) => issue.type === "aboveAvailable");
    const size = state.issues.find((issue) => issue.type === "aboveSize");
    if (above) note = `You have ${dollars(available)} available. Add funds or lower the amount.`;
    else if (size && size.type === "aboveSize")
      note = `You can add up to ${dollars(size.maximum)}. Margin cannot be more than the ${dollars(snapshot.position.size)} size.`;
  }
  if (write.phase === "rejected") note = "Not added. Nothing was charged. Try again.";
  if (write.phase === "unknown") note = "We could not confirm this change. It may have gone through. Checking your position.";

  const valid = state.type === "valid";
  const after = state.type === "valid" ? state.after : undefined;

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section
        onKeyDown={onKeyDown}
        className="demo-sheet demo-glass-card mx-auto flex w-full max-w-[402px] flex-col gap-16 rounded-t-[38px] px-16 pt-16 pb-24"
      >
        <SheetHeader id="add-margin-title" title="Add margin" onClose={onClose} />
        <div className="flex flex-col items-center gap-4 pt-8">
          <output aria-live="polite" className="type-wide-balance text-text-primary">
            {label}
          </output>
          <p className="type-wide-caption text-text-secondary">{dollars(available)} available</p>
        </div>
        {after ? (
          <div className="flex flex-col gap-8 rounded-[16px] bg-bg-raised px-16 py-12">
            <div className="flex items-center justify-between">
              <StateWord state={after.assessment.state} />
              <span className="flex items-baseline gap-8">
                <span className="text-[20px] leading-[24px] tabular-nums">{riskPercent(after.risk.distanceToLiquidation)}</span>
                <span className="type-body-default text-text-secondary">to liquidation</span>
              </span>
            </div>
            <MeterTrack distance={after.risk.distanceToLiquidation} state={after.assessment.state} before={snapshot.risk.distanceToLiquidation} />
            <p className="type-wide-caption text-text-secondary">After: liquidation at {liquidationPrice(after.liquidationPrice, direction)}</p>
            <p className="type-wide-caption text-text-secondary">
              Before: {riskPercent(snapshot.risk.distanceToLiquidation)} to liquidation at {liquidationPrice(snapshot.liquidationPrice, direction)}
            </p>
            <dl className="mt-8 flex flex-col gap-12">
              <Change term="Liquidation price" from={liquidationPrice(snapshot.liquidationPrice, direction)} to={liquidationPrice(after.liquidationPrice, direction)} />
              <Change
                term="State"
                from={riskWord(snapshot.assessment.state)}
                to={riskWord(after.assessment.state)}
                fromDanger={snapshot.assessment.state === "danger"}
                toDanger={after.assessment.state === "danger"}
              />
              <Change term="Margin" from={dollars(snapshot.position.margin)} to={dollars(after.position.margin)} />
              <Change term="Leverage" from={effectiveLeverage(snapshot.effectiveLeverage)} to={effectiveLeverage(after.effectiveLeverage)} />
            </dl>
          </div>
        ) : null}
        {note ? <InlineNote>{note}</InlineNote> : null}
        {stale && !busy ? <StaleWrites /> : null}
        <PrimaryButton disabled={!valid || busy || stale} busy={busy} onClick={write.submit}>
          {write.phase === "submitting"
            ? `Adding ${label}…`
            : write.phase === "unknown"
              ? "Checking…"
              : write.phase === "rejected"
                ? "Try again"
                : `Add ${label}`}
        </PrimaryButton>
        <Keypad onPress={(key) => !busy && press(key)} />
      </section>
    </div>
  );
}

function Change({
  term,
  from,
  to,
  fromDanger,
  toDanger,
}: {
  readonly term: string;
  readonly from: string;
  readonly to: string;
  readonly fromDanger?: boolean;
  readonly toDanger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className="type-wide-label text-right text-text-primary">
        <span className={fromDanger ? "text-risk-danger" : undefined}>{from}</span>
        <span className="text-text-secondary" aria-hidden="true"> → </span>
        <span className="sr-only"> to </span>
        <span className={toDanger ? "text-risk-danger" : undefined}>{to}</span>
      </dd>
    </div>
  );
}
