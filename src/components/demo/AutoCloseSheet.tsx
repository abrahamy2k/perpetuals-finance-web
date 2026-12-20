"use client";

import type { ClipboardEvent, KeyboardEvent } from "react";
import { useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountInputState, AmountKey } from "@/core/amountInput";
import type { AutoCloseBasis } from "@/core/autoCloseForm";
import {
  STOP_LOSS_CHIPS,
  TAKE_PROFIT_CHIPS,
  autoCloseMessage,
  priceForReturn,
  resultAt,
  returnForPrice,
  returnText,
} from "@/core/autoCloseForm";
import type { Decimal } from "@/core/decimal";
import { exact, rounded } from "@/core/decimal";
import { fixed, price } from "@/core/format";
import { checkAutoClose } from "@/core/ticket";
import type { AutoClose } from "@/core/types";
import { Keypad, keypadKey } from "./Keypad";
import { PrimaryButton, SheetDialog, SheetHeader, StaleWrites } from "./Sheet";

type Side = "takeProfit" | "stopLoss";
type Field = `${Side}.${"price" | "return"}`;

/** What was typed on one side: a price or a return, kept exactly as typed; the other is derived. */
interface SideInput {
  readonly source: "price" | "return";
  readonly text: AmountInputState;
}

const HUNDRED = exact("100");
const priceInput = () => AmountInput.amountInput(7, 6);
const returnInput = () => AmountInput.amountInput(5, 2);

function fromPrice(value: Decimal | undefined): SideInput {
  return { source: "price", text: { ...priceInput(), text: value === undefined ? "" : value.toString() } };
}

export interface AutoCloseSheetProps {
  readonly open: boolean;
  readonly basis: AutoCloseBasis;
  readonly isLimit: boolean;
  readonly current: AutoClose;
  readonly onSet: (autoClose: AutoClose) => void;
  /** The market is Stale: the sheet keeps its figures and its write is disabled (live-data.md §7). */
  readonly stale?: boolean | undefined;
  readonly onClose: () => void;
}

/** T3 Auto close (Figma 1500:2360, 1584:5489, 1501:2463): take profit and stop loss, each as a price or a return. */
export function AutoCloseSheet(props: AutoCloseSheetProps) {
  return (
    <SheetDialog open={props.open} labelledBy="auto-close-title" onClose={props.onClose}>
      <AutoCloseBody {...props} />
    </SheetDialog>
  );
}

function AutoCloseBody({ basis, isLimit, current, onSet, onClose, stale = false }: AutoCloseSheetProps) {
  const editing = current.takeProfit !== undefined || current.stopLoss !== undefined;
  const [inputs, setInputs] = useState<Record<Side, SideInput>>({
    takeProfit: fromPrice(current.takeProfit),
    stopLoss: fromPrice(current.stopLoss),
  });
  const [active, setActive] = useState<Field>("takeProfit.price");

  /** The side's price and return, one typed and one derived. */
  function read(side: Side): { price?: Decimal; ret?: Decimal } {
    const input = inputs[side];
    const value = AmountInput.value(input.text);
    if (value === undefined || value.isZero()) return {};
    if (input.source === "price") return { price: value, ret: returnForPrice(value, basis) };
    const ret = side === "stopLoss" ? value.dividedBy(HUNDRED).negated() : value.dividedBy(HUNDRED);
    return { price: priceForReturn(ret, basis), ret };
  }

  const tp = read("takeProfit");
  const sl = read("stopLoss");
  const autoClose: AutoClose = { takeProfit: tp.price, stopLoss: sl.price };
  const { issues } = checkAutoClose({ ...basis, autoClose });
  const issueFor = (side: Side) =>
    issues.find((issue) => (side === "takeProfit" ? issue.type === "takeProfitWrongSide" : issue.type.startsWith("stopLoss")));
  const errors: Record<Side, string | undefined> = {
    takeProfit: (() => {
      const issue = issueFor("takeProfit");
      return issue && tp.price ? autoCloseMessage(issue, basis, tp.price, isLimit) : undefined;
    })(),
    stopLoss: (() => {
      const issue = issueFor("stopLoss");
      return issue && sl.price ? autoCloseMessage(issue, basis, sl.price, isLimit) : undefined;
    })(),
  };
  const empty = tp.price === undefined && sl.price === undefined;

  function edit(field: Field, change: (state: AmountInputState) => AmountInputState) {
    const [side, kind] = field.split(".") as [Side, "price" | "return"];
    setInputs((now) => {
      const before = now[side];
      // Typing into the other field of a side starts that field afresh.
      const start = before.source === kind ? before.text : kind === "price" ? priceInput() : returnInput();
      return { ...now, [side]: { source: kind, text: change(start) } };
    });
  }

  function press(key: AmountKey) {
    edit(active, (state) => AmountInput.press(state, key).state);
  }

  function onFieldKey(field: Field, event: KeyboardEvent<HTMLInputElement>) {
    const key = keypadKey(event);
    if (!key) return;
    event.preventDefault();
    edit(field, (state) => AmountInput.press(state, key).state);
  }

  function onFieldPaste(field: Field, event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const text = event.clipboardData.getData("text").replace(/[%+−-]/g, "");
    edit(field, (state) => AmountInput.paste(state, text).state);
  }

  function chip(side: Side, target: Decimal) {
    setInputs((now) => ({
      ...now,
      [side]: { source: "return", text: { ...returnInput(), text: fixed(target.abs().times(HUNDRED), 0, false) } },
    }));
    setActive(`${side}.return`);
  }

  function fieldText(side: Side, kind: "price" | "return"): string {
    const input = inputs[side];
    const values = side === "takeProfit" ? tp : sl;
    if (input.source === kind) {
      if (AmountInput.isEmpty(input.text)) return "";
      return kind === "price" ? AmountInput.display(input.text) : `${side === "stopLoss" ? "−" : "+"}${input.text.text}%`;
    }
    if (kind === "price") return values.price ? price(values.price) : "";
    return values.ret ? returnText(rounded(values.ret, 4)) : "";
  }

  const sections: ReadonlyArray<{ side: Side; title: string; chips: readonly Decimal[] }> = [
    { side: "takeProfit", title: "Take profit", chips: TAKE_PROFIT_CHIPS },
    { side: "stopLoss", title: "Stop loss", chips: STOP_LOSS_CHIPS },
  ];

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="demo-sheet demo-glass-card mx-auto flex w-full max-w-[402px] flex-col gap-16 rounded-t-[38px] px-16 pt-16 pb-24">
        <SheetHeader id="auto-close-title" title="Auto close" onClose={onClose} />
        {sections.map(({ side, title, chips }) => {
          const values = side === "takeProfit" ? tp : sl;
          const error = errors[side];
          const result = values.price && !error ? resultAt(values.price, basis) : undefined;
          return (
            <fieldset key={side} className="flex flex-col gap-8">
              <legend className="flex w-full items-baseline justify-between">
                <span className="type-wide-section text-text-primary">{title}</span>
                <span className="type-wide-caption text-text-secondary">Chips set the return on margin</span>
              </legend>
              <div className="mt-8 grid grid-cols-2 gap-12">
                {(["price", "return"] as const).map((kind) => {
                  const field: Field = `${side}.${kind}`;
                  const id = `auto-close-${side}-${kind}`;
                  const isError = Boolean(error) && kind === "price";
                  return (
                    <div key={kind} className="flex flex-col gap-4">
                      <label htmlFor={id} className="type-wide-caption text-text-secondary">
                        {kind === "price" ? `${title} price` : "Return"}
                      </label>
                      <input
                        id={id}
                        inputMode="none"
                        autoComplete="off"
                        value={fieldText(side, kind)}
                        placeholder={kind === "price" ? "$0.00" : "0%"}
                        onChange={() => undefined}
                        onFocus={() => setActive(field)}
                        onKeyDown={(event) => onFieldKey(field, event)}
                        onPaste={(event) => onFieldPaste(field, event)}
                        aria-invalid={isError}
                        aria-describedby={`${side}-note`}
                        className={`demo-field-input type-wide-label h-[50px] rounded-[14px] px-12 text-text-primary placeholder:text-text-muted ${
                          active === field ? "outline-2 outline-brand-accent" : ""
                        } ${isError ? "outline-2 outline-text-primary" : ""}`}
                      />
                    </div>
                  );
                })}
              </div>
              <div id={`${side}-note`} aria-live="polite" className="type-wide-caption min-h-16 text-text-secondary">
                {error ? (
                  <p className="flex gap-6 text-text-primary">
                    <span aria-hidden="true">!</span>
                    {error}
                  </p>
                ) : result && values.price ? (
                  <p className="grid grid-cols-2 gap-12">
                    <span>{result}</span>
                    <span>At {price(values.price)}</span>
                  </p>
                ) : null}
              </div>
              <div role="group" aria-label={`${title} return`} className="flex gap-8">
                {chips.map((target) => {
                  const selected = inputs[side].source === "return" && values.ret?.equals(target) === true;
                  return (
                    <button
                      key={target.toString()}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => chip(side, target)}
                      className={`type-label-chip h-36 min-w-[52px] rounded-full px-12 ${selected ? "bg-text-primary text-bg-canvas" : "demo-chip text-text-primary"}`}
                    >
                      {returnText(target).replace(".00", "")}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        {stale ? <StaleWrites /> : null}
        <div className="flex gap-12">
          {editing ? (
            <button
              type="button"
              disabled={stale}
              onClick={() => onSet({})}
              className="disabled:text-text-muted demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary"
            >
              Remove
            </button>
          ) : null}
          <div className="flex-1">
            <PrimaryButton disabled={empty || issues.length > 0 || stale} onClick={() => onSet(autoClose)}>
              Set
            </PrimaryButton>
          </div>
        </div>
        <Keypad onPress={press} />
      </section>
    </div>
  );
}
