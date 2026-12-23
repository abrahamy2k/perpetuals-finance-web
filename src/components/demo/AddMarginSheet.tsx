"use client";

import type { CSSProperties } from "react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountKey } from "@/core/amountInput";
import type { Decimal } from "@/core/decimal";
import { dollars, effectiveLeverage, liquidationPrice, riskPercent } from "@/core/format";
import type { WriteAnswer } from "@/core/orderAnswer";
import type { PositionSnapshot } from "@/core/position";
import type { AddMarginChipKey, ChosenChip } from "@/core/position";
import { addMargin, addMarginChipOrder, addMarginChips, followChips } from "@/core/position";
import { meterAxes } from "@/core/meterStyle";
import { SAFE_RULE, cautionThreshold, marginAddedResult, stateRowWord } from "@/core/copy";
import type { RiskState } from "@/core/risk";
import { Glyph } from "./Glyph";
import type { TradingRules } from "@/core/types";
import { MeterFigure, MeterTrack, StateWord } from "./DistanceMeter";
import { DangerGlyph } from "./Sheet";
import { Keypad } from "./Keypad";
import { InlineNote, PrimaryButton, SheetDialog, SheetHeader, StaleWrites, useLeave, useSending, useStill } from "./Sheet";
import { Unfold } from "./Unfold";
import { RESULT_MS, reducedMotion } from "./motion";
import { useTyping } from "./useTyping";
import { useWrite } from "./useWrite";

export interface AddMarginSheetProps {
  readonly open: boolean;
  readonly snapshot: PositionSnapshot;
  readonly available: Decimal;
  readonly rules: TradingRules;
  readonly answer: WriteAnswer;
  readonly onAnswered: () => void;
  readonly onAdded: (amount: Decimal) => void;
  /** No answer: the margin becomes a pending write on the position. */
  readonly onUnknown?: ((amount: Decimal) => void) | undefined;
  /** Opens Add funds over this sheet, which keeps its amount. */
  readonly onAddFunds?: (() => void) | undefined;
  /** The market is Stale: the sheet keeps its figures and its write is disabled. */
  readonly stale?: boolean | undefined;
  readonly onClose: () => void;
}

/** Add margin: the amount, then before and after on one track; the liquidation price moves away. */
export function AddMarginSheet(props: AddMarginSheetProps) {
  return (
    <SheetDialog open={props.open} labelledBy="add-margin-title" onClose={props.onClose}>
      <AddMarginBody {...props} />
    </SheetDialog>
  );
}

interface Added {
  readonly amount: Decimal;
  /** What the form read when the margin was added, for the 160 ms it takes to fade. */
  readonly available: Decimal;
  readonly before: PositionSnapshot;
  readonly after: PositionSnapshot;
}

/**
 * One sheet from the form to its result. When the margin is added the form fades where it stands, the result
 * fades in where it will stay, and the sheet takes the result's height in place (RESULT_MS): it never leaves
 * and never enters again. With Reduce Motion the result simply replaces the form.
 */
function AddMarginBody({ onAdded, ...props }: AddMarginSheetProps) {
  const [added, setAdded] = useState<Added | undefined>(undefined);
  const [formGone, setFormGone] = useState(false);
  const leave = useLeave(props.onClose);
  const sheet = useRef<HTMLElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = sheet.current;
    if (!added || !element || !form.current || !result.current) return undefined;
    // From the form's height to the result's: the first is set and laid out, so the second is a transition.
    element.style.height = `${form.current.offsetHeight}px`;
    void element.offsetHeight;
    element.style.height = `${result.current.offsetHeight}px`;
    const faded = window.setTimeout(() => setFormGone(true), RESULT_MS.formOut);
    const landed = window.setTimeout(() => element.style.removeProperty("height"), RESULT_MS.sheet);
    return () => {
      window.clearTimeout(faded);
      window.clearTimeout(landed);
    };
  }, [added]);

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && leave()}>
      <section
        ref={sheet}
        className="demo-sheet demo-glass-card demo-sheet-resize relative mx-auto flex w-full max-w-[402px] flex-col justify-end overflow-clip rounded-t-[38px]"
      >
        {formGone ? null : (
          <div ref={form} inert={added !== undefined} className={added ? "demo-form-out absolute inset-x-0 bottom-0" : undefined}>
            <AddMarginForm
              {...props}
              snapshot={added?.before ?? props.snapshot}
              available={added?.available ?? props.available}
              titleId={added ? "add-margin-form-title" : "add-margin-title"}
              onAdded={(done) => {
                setAdded(done);
                setFormGone(reducedMotion());
                onAdded(done.amount);
              }}
            />
          </div>
        )}
        {added ? (
          <div ref={result} className="demo-result-in relative">
            <AddedResult added={added} onDone={props.onClose} />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function AddMarginForm({
  snapshot: latest,
  available,
  rules,
  answer,
  onAnswered,
  onAdded,
  onUnknown,
  onAddFunds,
  onClose,
  stale = false,
  titleId,
}: Omit<AddMarginSheetProps, "onAdded"> & { readonly titleId: string; readonly onAdded: (added: Added) => void }) {
  const [pressing, setPressing] = useState(false);
  const snapshot = useStill(latest, pressing);
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  // The chip that filled the amount; typing clears it.
  // Nothing is chosen when the sheet opens, so the button waits for an amount.
  const [chosen, setChosen] = useState<ChosenChip | undefined>(undefined);
  const chip = chosen?.key;
  const typed = AmountInput.value(amount);
  const state = typed === undefined ? ({ type: "empty" } as const) : addMargin(snapshot.position, typed, available, snapshot.markPrice, rules);
  const write = useWrite(
    answer,
    () => {
      // Available fell while this was being answered and no longer covers it: nothing is added, and the note says why.
      if (!typed || state.type !== "valid") return false;
      onAdded({ amount: typed, available, before: snapshot, after: state.after });
      return true;
    },
    onAnswered,
    onUnknown && typed && state.type === "valid" ? () => onUnknown(typed) : undefined,
  );
  const busy = write.phase === "submitting" || write.phase === "unknown";
  // The chips follow the price until the margin is sent. The chosen one takes the amount up with it.
  const chips = useStill(useMemo(() => followChips(addMarginChips(snapshot.position, snapshot.markPrice, rules), chosen), [snapshot, rules, chosen]), busy);
  const follow = chosen && chips[chosen.key];
  if (chosen && follow && !follow.equals(chosen.amount)) choose(chosen.key, follow);
  const leave = useSending(write.phase === "submitting", onClose);
  const direction = snapshot.position.direction;
  const label = AmountInput.isEmpty(amount) ? "$0" : AmountInput.display(amount);

  function choose(key: AddMarginChipKey, dollarsWhole: Decimal) {
    setChosen({ key, amount: dollarsWhole });
    setAmount(AmountInput.paste(AmountInput.amountInput(), dollarsWhole.toFixed(0)).state);
  }

  function type(change: (state: AmountInput.AmountInputState) => AmountInput.AmountInputState) {
    if (busy) return;
    setChosen(undefined);
    setAmount(change);
    if (write.phase === "rejected") write.reset();
  }
  const press = (key: AmountKey) => type((current) => AmountInput.press(current, key).state);
  const root = useTyping<HTMLDivElement>(press, (text) => AmountInput.paste(amount, text).accepted && type((current) => AmountInput.paste(current, text).state));

  const above = state.type !== "empty" && state.issues.some((issue) => issue.type === "aboveAvailable");
  let note: string | undefined;
  if (state.type !== "empty") {
    const size = state.issues.find((issue) => issue.type === "aboveSize");
    if (above) note = "More than you have available.";
    else if (size && size.type === "aboveSize")
      note = `You can add up to ${dollars(size.maximum)}.`;
  }
  if (write.phase === "rejected") note = "Not added. Nothing was charged. Try again.";
  if (write.phase === "unknown") note = "We could not confirm this change. It may have gone through. Checking your position.";

  const valid = state.type === "valid";
  const after = state.type === "valid" ? state.after : undefined;

  // Reach Safe first, Leave Danger second, the same style; order is the only emphasis.
  const chipList = addMarginChipOrder(chips);
  // The card's reading: the position now until a valid amount, then the position after it.
  const reading = after ?? snapshot;

  return (
    <div ref={root} className="flex flex-col gap-16 px-16 pt-16 pb-24">
      <SheetHeader id={titleId} title="Add margin" onClose={leave} sending={write.phase === "submitting"} />
      <div className="flex flex-col items-center gap-4 pt-8">
        {/* An amount that follows the price is not read out at each one. */}
        <output aria-live={chosen ? "off" : "polite"} className="type-wide-balance text-text-primary">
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
                choose(item.key, item.amount);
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
        The part whose height follows the amount. Each block that comes or goes unfolds, so the sheet's top edge
        moves on one curve while the Add button and the keypad stay where they are.
      */}
      <div>
        {/*
          DistanceMeter Full, stacked: on open it shows the position now; a valid amount
          replaces it in place with the after reading, and the figure steps to the after state's width.
        */}
        <div className="flex flex-col gap-8 rounded-[16px] bg-bg-raised px-16 py-12">
          <div>
            <p className="flex items-baseline gap-8 whitespace-nowrap">
              <MeterFigure distance={reading.risk.distanceToLiquidation} state={reading.assessment.state} slot={false} />
              <span className="type-body-default text-text-secondary">to liquidation</span>
            </p>
            <Unfold>
              {reading.assessment.state !== "safe" ? (
                <div className="demo-row-in pt-4">
                  <StateWord state={reading.assessment.state} threshold={cautionThreshold(reading.assessment)} uniform />
                </div>
              ) : null}
            </Unfold>
          </div>
          <MeterTrack
            distance={reading.risk.distanceToLiquidation}
            state={reading.assessment.state}
            before={after ? snapshot.risk.distanceToLiquidation : undefined}
            beforeState={snapshot.assessment.state}
          />
          <div>
            <p className="type-wide-caption text-text-secondary">Liquidation at {liquidationPrice(reading.liquidationPrice, direction)}</p>
            <Unfold>
              {after ? (
                <p className="demo-row-in type-wide-caption pt-8 text-text-secondary">
                  Before: {riskPercent(snapshot.risk.distanceToLiquidation)} to liquidation at {liquidationPrice(snapshot.liquidationPrice, direction)}
                </p>
              ) : null}
            </Unfold>
          </div>
        </div>
        <Unfold>
          {/* Safe's rule, here and nowhere else, while Reach Safe is chosen. */}
          {after && chip === "reachSafe" ? <p className="demo-row-in type-wide-label pt-8 text-text-secondary">{SAFE_RULE}</p> : null}
          {/* Two rows under the card: the card already states the liquidation, the amount is the margin. */}
          {after ? (
            <dl className="demo-row-in flex flex-col gap-12 pt-16">
              <Change term="Leverage" from={effectiveLeverage(snapshot.effectiveLeverage)} to={effectiveLeverage(after.effectiveLeverage)} />
              <StateChange from={snapshot} to={after} />
            </dl>
          ) : null}
          {note ? (
            <div className="demo-row-in pt-16">
              <InlineNote>{note}</InlineNote>
            </div>
          ) : null}
          {write.phase === "unknown" && onUnknown ? (
            <p className="demo-row-in type-wide-caption pt-16 text-center text-text-secondary">You can close this. The position shows Pending until it clears.</p>
          ) : null}
          {stale && !busy ? (
            <div className="demo-row-in pt-16">
              <StaleWrites />
            </div>
          ) : null}
        </Unfold>
      </div>
      {above && onAddFunds && !busy ? (
        <PrimaryButton onClick={onAddFunds}>Add funds</PrimaryButton>
      ) : (
        <PrimaryButton disabled={!valid || busy || stale} busy={busy} onClick={write.submit} onPressing={setPressing}>
          {write.phase === "submitting"
            ? `Adding ${label}…`
            : write.phase === "unknown"
              ? "Checking…"
              : write.phase === "rejected"
                ? "Try again"
                : `Add ${label}`}
        </PrimaryButton>
      )}
      <Keypad onPress={press} />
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

/** One state as the row label says it: Danger with its triangle and colour, Caution grey with its threshold, Safe plain. */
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

/** "State Danger → Caution · under 5%": the word Caution never stands without its threshold. */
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

/** Margin added: the new reading, and that the return is now measured on the larger margin. */
function AddedResult({ added, onDone }: { readonly added: Added; readonly onDone: () => void }) {
  const { before, after } = added;
  const { headline, note } = marginAddedResult(added.amount, after);
  return (
    <div className="flex flex-col gap-16 px-16 pt-24 pb-24">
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
    </div>
  );
}

/**
 * The room coming back: "4.3% → 6.9% to liquidation", each figure in its state's width. The before figure is
 * the past, small and grey. The after one is set at Distance/Display (44 px): it keeps the before state's width
 * while the sheet lands and for a moment more, then steps to its own once, on duration/step. Its final width is
 * reserved from the start, so the arrow and the before figure never shift. The wait and the step are one CSS
 * animation (`demo-figure-step`), on the same clock as the sheet: closing stops it, and with Reduce Motion there
 * is none, so the figure has its final width from the first frame.
 */
function RoomBack({ before, after }: { readonly before: PositionSnapshot; readonly after: PositionSnapshot }) {
  const figure = riskPercent(after.risk.distanceToLiquidation);
  const reserve = { "--reserve-axes": meterAxes(after.assessment.state) } as CSSProperties;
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
        <span className="demo-reserve tabular-nums text-[44px] leading-[52px]" data-reserve={figure} style={reserve}>
          <span
            className="demo-distance-figure demo-figure-step justify-self-start text-text-primary"
            data-meter-state={after.assessment.state}
            style={{ fontVariationSettings: meterAxes(after.assessment.state), "--axes-before": meterAxes(before.assessment.state) } as CSSProperties}
          >
            {figure}
          </span>
        </span>
      </span>
      <span className="type-body-default text-text-secondary">to liquidation</span>
    </p>
  );
}
