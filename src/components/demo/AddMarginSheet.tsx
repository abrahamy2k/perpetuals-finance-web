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
import { addMargin, addMarginChips } from "@/core/position";
import { cautionThreshold } from "@/core/copy";
import { Glyph } from "./Glyph";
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

interface Added {
  readonly amount: Decimal;
  readonly after: PositionSnapshot;
  readonly fromLeverage: Decimal;
}

function AddMarginBody({ snapshot, available, rules, answer, onAnswered, onAdded, onClose, stale = false }: AddMarginSheetProps) {
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  // The chip that filled the amount; typing clears it (flows.md §5 F).
  const [chip, setChip] = useState<"leaveDanger" | "reachSafe" | undefined>(undefined);
  const [added, setAdded] = useState<Added | undefined>(undefined);
  // Chips come from the position as the sheet opened: a result keeps them from jumping.
  const [chips] = useState(() => addMarginChips(snapshot.position, snapshot.markPrice, rules));
  const typed = AmountInput.value(amount);
  const state = typed === undefined ? ({ type: "empty" } as const) : addMargin(snapshot.position, typed, available, snapshot.markPrice, rules);
  const write = useWrite(
    answer,
    () => {
      if (!typed || state.type === "empty") return;
      setAdded({ amount: typed, after: state.after, fromLeverage: snapshot.effectiveLeverage });
      onAdded(typed);
    },
    onAnswered,
  );
  const busy = write.phase === "submitting" || write.phase === "unknown";
  const direction = snapshot.position.direction;
  const label = AmountInput.isEmpty(amount) ? "$0" : AmountInput.display(amount);

  function press(key: AmountKey) {
    setChip(undefined);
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

  if (added) return <AddedResult added={added} direction={direction} onDone={onClose} />;

  const chipList = [
    chips.leaveDanger ? { key: "leaveDanger" as const, label: "Leave Danger", amount: chips.leaveDanger } : undefined,
    chips.reachSafe ? { key: "reachSafe" as const, label: "Reach Safe", amount: chips.reachSafe } : undefined,
  ].flatMap((item) => (item ? [item] : []));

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
        {chipList.length > 0 ? (
          <div role="group" aria-label="Suggested amounts" className="flex justify-center gap-8">
            {chipList.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={chip === item.key}
                disabled={busy}
                onClick={() => {
                  setChip(item.key);
                  setAmount(AmountInput.paste(AmountInput.amountInput(), item.amount.toFixed(0)).state);
                  if (write.phase === "rejected") write.reset();
                }}
                className={`type-label-chip h-44 rounded-full px-16 ${chip === item.key ? "bg-text-primary text-bg-canvas" : "demo-chip text-text-primary"}`}
              >
                {item.label} ${item.amount.toFixed(0)}
              </button>
            ))}
          </div>
        ) : null}
        {after ? (
          <div className="flex flex-col gap-8 rounded-[16px] bg-bg-raised px-16 py-12">
            <div className="flex items-center justify-between">
              <StateWord state={after.assessment.state} threshold={cautionThreshold(after.assessment)} />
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

/** P4 Added (Figma Add margin result): the new reading and what the return is measured on now. */
function AddedResult({ added, direction, onDone }: { readonly added: Added; readonly direction: "long" | "short"; readonly onDone: () => void }) {
  const { after } = added;
  return (
    <div className="flex min-h-full flex-col justify-end">
      <section className="demo-sheet demo-glass-card mx-auto flex w-full max-w-[402px] flex-col gap-16 rounded-t-[38px] px-16 pt-24 pb-24">
        <div className="flex flex-col items-center gap-8 text-center">
          <span className="flex size-[52px] items-center justify-center rounded-full bg-surface-glass text-brand-accent-soft">
            <Glyph icon="/app/icons/ui/check.svg" size={24} />
          </span>
          <div role="status">
            <h2 id="add-margin-title" className="type-brand-button text-text-primary">
              {dollars(added.amount)} added. Liquidation now {liquidationPrice(after.liquidationPrice, direction)}.
            </h2>
          </div>
          <p className="type-wide-caption text-text-secondary">To liquidation</p>
          <p className="type-wide-balance text-text-primary">{riskPercent(after.risk.distanceToLiquidation)}</p>
        </div>
        <dl className="flex flex-col gap-12">
          <Change term="Margin" from={dollars(after.position.margin.minus(added.amount))} to={dollars(after.position.margin)} />
          <Change term="Leverage" from={effectiveLeverage(added.fromLeverage)} to={effectiveLeverage(after.effectiveLeverage)} />
          <div className="flex items-center justify-between gap-16">
            <dt className="type-wide-label text-text-secondary">State</dt>
            <dd className="type-wide-label text-right text-text-primary">{riskWord(after.assessment.state)}</dd>
          </div>
        </dl>
        <p className="type-wide-caption text-text-secondary">Return is now measured on {dollars(after.position.margin)} of margin.</p>
        <PrimaryButton onClick={onDone}>Done</PrimaryButton>
      </section>
    </div>
  );
}
