"use client";

import type { KeyboardEvent } from "react";
import { useEffect, useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountKey } from "@/core/amountInput";
import type { Decimal } from "@/core/decimal";
import { dollars, effectiveLeverage, liquidationPrice, riskPercent } from "@/core/format";
import type { WriteAnswer } from "@/core/orderAnswer";
import type { PositionSnapshot } from "@/core/position";
import type { AddMarginChipKey } from "@/core/position";
import { addMargin, addMarginChipOrder, addMarginChips } from "@/core/position";
import { meterAxes } from "@/core/meterStyle";
import { SAFE_RULE, cautionThreshold, marginAddedResult, stateRowWord } from "@/core/copy";
import type { RiskState } from "@/core/risk";
import { Glyph } from "./Glyph";
import type { TradingRules } from "@/core/types";
import { MeterFigure, MeterTrack, StateWord } from "./DistanceMeter";
import { DangerGlyph } from "./Sheet";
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
  /** No answer: the margin becomes a pending write on the position (flows.md §6, v2.5). */
  readonly onUnknown?: ((amount: Decimal) => void) | undefined;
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
  readonly before: PositionSnapshot;
  readonly after: PositionSnapshot;
}

function AddMarginBody({ snapshot, available, rules, answer, onAnswered, onAdded, onUnknown, onClose, stale = false }: AddMarginSheetProps) {
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  // The chip that filled the amount; typing clears it (flows.md §5 F).
  // Nothing is chosen when the sheet opens (v2.4), so the button waits for an amount.
  const [chip, setChip] = useState<AddMarginChipKey | undefined>(undefined);
  const [added, setAdded] = useState<Added | undefined>(undefined);
  // Chips come from the position as the sheet opened: a result keeps them from jumping.
  const [chips] = useState(() => addMarginChips(snapshot.position, snapshot.markPrice, rules));
  const typed = AmountInput.value(amount);
  const state = typed === undefined ? ({ type: "empty" } as const) : addMargin(snapshot.position, typed, available, snapshot.markPrice, rules);
  const write = useWrite(
    answer,
    () => {
      if (!typed || state.type === "empty") return;
      setAdded({ amount: typed, before: snapshot, after: state.after });
      onAdded(typed);
    },
    onAnswered,
    onUnknown && typed ? () => onUnknown(typed) : undefined,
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

  if (added) return <AddedResult added={added} onDone={onClose} />;

  // Reach Safe first, Leave Danger second, the same style; order is the only emphasis (flows.md §5 F).
  const chipList = addMarginChipOrder(chips);
  // The card's reading: the position now until a valid amount, then the position after it.
  const reading = after ?? snapshot;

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
          <div role="group" aria-label="Suggested amounts" className="flex flex-wrap gap-8">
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
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
        {/*
          DistanceMeter Full, stacked (flows.md §3, v2.5): on open it shows the position now; a valid amount
          replaces it in place with the after reading, and the figure steps to the after state's width.
        */}
        <div className="flex flex-col gap-8 rounded-[16px] bg-bg-raised px-16 py-12">
          <div className="flex flex-col gap-4">
            <p className="flex items-baseline gap-8 whitespace-nowrap">
              <MeterFigure distance={reading.risk.distanceToLiquidation} state={reading.assessment.state} slot={false} />
              <span className="type-body-default text-text-secondary">to liquidation</span>
            </p>
            {reading.assessment.state !== "safe" ? (
              <StateWord state={reading.assessment.state} threshold={cautionThreshold(reading.assessment)} uniform />
            ) : null}
          </div>
          <MeterTrack
            distance={reading.risk.distanceToLiquidation}
            state={reading.assessment.state}
            before={after ? snapshot.risk.distanceToLiquidation : undefined}
            beforeState={snapshot.assessment.state}
          />
          <p className="type-wide-caption text-text-secondary">Liquidation at {liquidationPrice(reading.liquidationPrice, direction)}</p>
          {after ? (
            <p className="type-wide-caption text-text-secondary">
              Before: {riskPercent(snapshot.risk.distanceToLiquidation)} to liquidation at {liquidationPrice(snapshot.liquidationPrice, direction)}
            </p>
          ) : null}
        </div>
        {/* Safe's rule, here and nowhere else, while Reach Safe is chosen (Abraham, 21 Dec 2026). */}
        {after && chip === "reachSafe" ? <p className="type-wide-label -mt-8 text-text-secondary">{SAFE_RULE}</p> : null}
        {/* Two rows under the card (flows.md §5 F): the card already states the liquidation, the amount is the margin. */}
        {after ? (
          <dl className="flex flex-col gap-12">
            <Change term="Leverage" from={effectiveLeverage(snapshot.effectiveLeverage)} to={effectiveLeverage(after.effectiveLeverage)} />
            <StateChange from={snapshot} to={after} />
          </dl>
        ) : null}
        {note ? <InlineNote>{note}</InlineNote> : null}
        {write.phase === "unknown" && onUnknown ? (
          <p className="type-wide-caption text-center text-text-secondary">You can close this. The position shows Pending until it clears.</p>
        ) : null}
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

function Change({ term, from, to }: { readonly term: string; readonly from: string; readonly to: string }) {
  return (
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className="type-wide-label text-right text-text-primary">
        <span>{from}</span>
        <span className="text-text-secondary" aria-hidden="true"> → </span>
        <span className="sr-only"> to </span>
        <span>{to}</span>
      </dd>
    </div>
  );
}

/** One state as the row label says it (§17.2): Danger with its triangle and colour, Caution grey with its threshold, Safe plain. */
function RowState({ snapshot }: { readonly snapshot: PositionSnapshot }) {
  const state: RiskState = snapshot.assessment.state;
  const word = stateRowWord(snapshot.assessment);
  if (state === "danger") {
    return (
      <span className="inline-flex items-center gap-4 text-risk-danger">
        <DangerGlyph className="shrink-0" />
        {word}
      </span>
    );
  }
  return <span className={state === "caution" ? "text-text-secondary" : "text-text-primary"}>{word}</span>;
}

/** "State Danger → Caution · under 5%": the word Caution never stands without its threshold (flows.md §5 F). */
function StateChange({ from, to }: { readonly from: PositionSnapshot; readonly to: PositionSnapshot }) {
  return (
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">State</dt>
      <dd className="type-wide-label flex items-center justify-end gap-x-6 text-right whitespace-nowrap">
        <RowState snapshot={from} />
        <span className="text-text-secondary" aria-hidden="true">
          →
        </span>
        <span className="sr-only"> to </span>
        <RowState snapshot={to} />
      </dd>
    </div>
  );
}

/** P4 Added (Figma 1737:11650): the new reading, and that the return is now measured on the larger margin. */
function AddedResult({ added, onDone }: { readonly added: Added; readonly onDone: () => void }) {
  const { before, after } = added;
  const { headline, note } = marginAddedResult(added.amount, after);
  return (
    <div className="flex min-h-full flex-col justify-end">
      <section className="demo-sheet demo-glass-card mx-auto flex w-full max-w-[402px] flex-col gap-16 rounded-t-[38px] px-16 pt-24 pb-24">
        <div className="flex flex-col items-center gap-8 text-center">
          <span className="flex size-[52px] items-center justify-center rounded-full bg-surface-glass text-brand-accent-soft">
            <Glyph icon="/app/icons/ui/check.svg" size={24} />
          </span>
          <div role="status">
            <h2 id="add-margin-title" className="type-brand-button text-text-primary">
              {headline}
            </h2>
          </div>
          <RoomBack before={before} after={after} />
        </div>
        <dl className="flex flex-col gap-12">
          <Change term="Margin" from={dollars(before.position.margin)} to={dollars(after.position.margin)} />
          <Change term="Leverage" from={effectiveLeverage(before.effectiveLeverage)} to={effectiveLeverage(after.effectiveLeverage)} />
          <StateChange from={before} to={after} />
        </dl>
        <p className="type-wide-caption text-text-secondary">{note}</p>
        <PrimaryButton onClick={onDone}>Done</PrimaryButton>
      </section>
    </div>
  );
}

/**
 * The room coming back (Proposal A, accepted 21 Dec 2026): "4.3% → 6.9% to liquidation", each figure in its
 * state's width. The before figure is the past, small and grey; the after one is set at Distance/Display (44 px),
 * arrives in the before style and steps to its own once, on duration/step (Reduce Motion snaps through the global rule).
 */
function RoomBack({ before, after }: { readonly before: PositionSnapshot; readonly after: PositionSnapshot }) {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setArrived(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return (
    <p className="flex flex-col items-center gap-2" data-room-back>
      <span className="flex items-baseline justify-center gap-8 whitespace-nowrap">
        <span className="demo-distance-figure text-[20px] leading-[24px] text-text-secondary" data-meter-state={before.assessment.state} style={{ fontVariationSettings: meterAxes(before.assessment.state) }}>
          {riskPercent(before.risk.distanceToLiquidation)}
        </span>
        <span aria-hidden="true" className="text-text-secondary">
          →
        </span>
        <span className="sr-only">to</span>
        <span
          className="demo-distance-figure text-[44px] leading-[52px] text-text-primary"
          data-meter-state={after.assessment.state}
          style={{ fontVariationSettings: meterAxes(arrived ? after.assessment.state : before.assessment.state) }}
        >
          {riskPercent(after.risk.distanceToLiquidation)}
        </span>
      </span>
      <span className="type-body-default text-text-secondary">to liquidation</span>
    </p>
  );
}
