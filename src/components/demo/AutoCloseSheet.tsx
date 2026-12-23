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
import { fixed, price, priceScale } from "@/core/format";
import { checkAutoClose } from "@/core/ticket";
import type { AutoClose } from "@/core/types";
import { AutoCloseChart } from "./AutoCloseChart";
import { Keypad, keypadKey } from "./Keypad";
import type { PricePoint } from "./priceHistory";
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

/** A price that is set or placed, with every decimal it is shown with: $67.10, not $67.1. */
function fromPrice(value: Decimal | undefined): SideInput {
  return { source: "price", text: value === undefined ? priceInput() : AmountInput.fill(priceInput(), value.toFixed(Math.max(priceScale(value), value.decimalPlaces()))) };
}

export interface AutoCloseSheetProps {
  readonly open: boolean;
  readonly basis: AutoCloseBasis;
  readonly isLimit: boolean;
  readonly current: AutoClose;
  readonly onSet: (autoClose: AutoClose) => void;
  /** The market is Stale: the sheet keeps its figures and its write is disabled. */
  readonly stale?: boolean | undefined;
  /** The day's price, to set the two lines by hand. Without it, on a ticket, the sheet has its keypad only. */
  readonly points?: readonly PricePoint[] | undefined;
  /** The position is in Danger: its liquidation line takes the colour. */
  readonly danger?: boolean | undefined;
  readonly onClose: () => void;
}

/** Auto close: take profit and stop loss, moved by hand on the chart of an open position, or typed as a price or a return. */
export function AutoCloseSheet(props: AutoCloseSheetProps) {
  return (
    <SheetDialog open={props.open} labelledBy="auto-close-title" onClose={props.onClose}>
      <AutoCloseBody {...props} />
    </SheetDialog>
  );
}

function AutoCloseBody({ basis, isLimit, current, onSet, onClose, stale = false, points, danger = false }: AutoCloseSheetProps) {
  const editing = current.takeProfit !== undefined || current.stopLoss !== undefined;
  const [inputs, setInputs] = useState<Record<Side, SideInput>>({
    takeProfit: fromPrice(current.takeProfit),
    stopLoss: fromPrice(current.stopLoss),
  });
  const [active, setActive] = useState<Field>("takeProfit.price");
  // One place, two ways to say the same thing: the lines, or the keypad once a field is touched.
  const [typing, setTyping] = useState(false);
  const chart = points !== undefined && !typing;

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
      return issue && tp.price ? autoCloseMessage(issue, basis, isLimit) : undefined;
    })(),
    stopLoss: (() => {
      const issue = issueFor("stopLoss");
      return issue && sl.price ? autoCloseMessage(issue, basis, isLimit) : undefined;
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

  function moved(side: Side, to: Decimal) {
    setInputs((now) => ({ ...now, [side]: fromPrice(to) }));
    setActive(`${side}.price`);
  }

  function press(key: AmountKey) {
    edit(active, (state) => AmountInput.press(state, key).state);
  }

  function onFieldKey(field: Field, event: KeyboardEvent<HTMLInputElement>) {
    const key = keypadKey(event);
    if (!key) return;
    event.preventDefault();
    setTyping(true);
    edit(field, (state) => AmountInput.press(state, key).state);
  }

  function onFieldPaste(field: Field, event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    setTyping(true);
    const text = event.clipboardData.getData("text").replace(/[%+−-]/g, "");
    edit(field, (state) => AmountInput.paste(state, text).state);
  }

  function chip(side: Side, target: Decimal) {
    setInputs((now) => ({
      ...now,
      [side]: { source: "return", text: AmountInput.fill(returnInput(), fixed(target.abs().times(HUNDRED), 0, false)) },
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
      <section className="demo-sheet demo-glass-card mx-auto mb-8 flex w-[calc(100%-16px)] max-w-[386px] flex-col gap-16 rounded-[38px] px-16 pt-16 pb-24">
        <div className="relative">
          <SheetHeader id="auto-close-title" title="Auto close" onClose={onClose} />
          {points ? (
            <button type="button" onClick={() => setTyping(chart)} className="type-brand-link absolute top-0 right-0 min-h-44 px-8 text-brand-accent-soft">
              {chart ? "Type" : "Chart"}
            </button>
          ) : null}
        </div>
        <div className="demo-ticket-rows flex flex-col rounded-[20px] px-16">
          {sections.map(({ side, title }) => {
            const values = side === "takeProfit" ? tp : sl;
            const error = errors[side];
            const result = values.price && !error ? resultAt(values.price, basis) : undefined;
            const id = `auto-close-${side}-price`;
            const isActive = active.startsWith(side);
            // Beside its line a side reads the return of its real price; typed, it reads what was typed.
            const ret = chart && values.price ? returnText(rounded(returnForPrice(values.price, basis), 4)) : fieldText(side, "return");
            return (
              <div key={side} className="flex flex-col gap-12 py-8">
                <div className="flex items-center justify-between gap-12 max-[300px]:flex-col max-[300px]:items-stretch max-[300px]:gap-4">
                  <label htmlFor={id} className="type-wide-label text-text-primary">
                    {title}
                    <span className="sr-only"> price</span>
                  </label>
                  <input
                    id={id}
                    inputMode="none"
                    autoComplete="off"
                    value={fieldText(side, "price")}
                    placeholder="$0.00"
                    onChange={() => undefined}
                    onFocus={() => setActive(`${side}.price`)}
                    onClick={() => {
                      setActive(`${side}.price`);
                      setTyping(true);
                    }}
                    onKeyDown={(event) => onFieldKey(`${side}.price`, event)}
                    onPaste={(event) => onFieldPaste(`${side}.price`, event)}
                    aria-invalid={Boolean(error)}
                    aria-describedby={`${side}-note`}
                    className={`demo-field-input type-wide-label h-40 w-[148px] max-[300px]:w-full rounded-[12px] px-12 text-right text-text-primary placeholder:text-text-muted ${
                      isActive && !chart ? "outline-2 outline-brand-accent" : ""
                    }`}
                  />
                </div>
                {/* A line that is moved reads its own figures; here only what is wrong is said then. */}
                <p id={`${side}-note`} aria-live={chart && !error ? "off" : "polite"} className="type-wide-caption -mt-8 text-right text-text-muted empty:hidden">
                  {error ? (
                    <span className="text-text-secondary">{error}</span>
                  ) : result ? (
                    <>
                      <span className="whitespace-nowrap">{ret} ·</span> <span className="whitespace-nowrap">{result.split(" ")[0]}</span> {result.split(" ").slice(1).join(" ")}
                    </>
                  ) : null}
                </p>
              </div>
            );
          })}
        </div>
        {chart ? (
          <AutoCloseChart
            basis={basis}
            values={{ takeProfit: tp.price, stopLoss: sl.price }}
            refused={{ takeProfit: errors.takeProfit !== undefined, stopLoss: errors.stopLoss !== undefined }}
            points={points}
            danger={danger}
            disabled={stale}
            onMove={moved}
          />
        ) : (() => {
          const side: Side = active.startsWith("stopLoss") ? "stopLoss" : "takeProfit";
          const section = sections.find((item) => item.side === side) ?? sections[0];
          const values = side === "takeProfit" ? tp : sl;
          return (
            <div role="group" aria-label={`${section?.title ?? ""} return`} className="-mt-4 flex gap-8 max-[300px]:flex-wrap">
              {section?.chips.map((target) => {
                const selected = inputs[side].source === "return" && values.ret?.equals(target) === true;
                return (
                  <button
                    key={`${side}-${target.toString()}`}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => chip(side, target)}
                    className={`type-label-chip h-36 flex-1 rounded-full px-12 ${selected ? "bg-text-primary text-bg-canvas" : "demo-chip text-text-primary"}`}
                  >
                    {returnText(target).replace(".00", "")}
                  </button>
                );
              })}
            </div>
          );
        })()}
        {points && typing ? <Keypad onPress={press} /> : null}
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
        {points ? null : <Keypad onPress={press} />}
      </section>
    </div>
  );
}
