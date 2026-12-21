import type { Decimal } from "./decimal";
import { exact } from "./decimal";
import type { Separators } from "./format";
import { US_SEPARATORS, grouped, localise } from "./format";

/**
 * The amount being typed on the keypad, as a small immutable state machine.
 * It keeps exactly what was typed, so `$70`, `$70.` and `$70.5` are different
 * states, and it refuses keys that would produce an invalid amount.
 * Mirrors `AmountInput` in the Swift core.
 */

export type AmountKey = { readonly type: "digit"; readonly digit: number } | { readonly type: "decimalSeparator" } | { readonly type: "delete" };

export interface AmountInputState {
  readonly maxIntegerDigits: number;
  readonly maxFractionDigits: number;
  /** Canonical text: digits with a period as the decimal mark. Empty when nothing is typed. */
  readonly text: string;
}

export interface AmountInputResult {
  readonly state: AmountInputState;
  /** False when the key was refused, so the interface can respond. */
  readonly accepted: boolean;
}

export function amountInput(maxIntegerDigits = 7, maxFractionDigits = 2): AmountInputState {
  return { maxIntegerDigits, maxFractionDigits, text: "" };
}

export function isEmpty(state: AmountInputState): boolean {
  return state.text === "";
}

/** The typed amount, or `undefined` when nothing is typed. */
export function value(state: AmountInputState): Decimal | undefined {
  if (state.text === "") return undefined;
  return exact(state.text.endsWith(".") ? `${state.text}0` : state.text);
}

/**
 * The amount as typed, with a dollar sign and the region's separators: `$0`, `$70.5`,
 * `$1,950.14` in the US, `$1.950,14` where the comma is the decimal mark.
 */
export function display(state: AmountInputState, separators: Separators = US_SEPARATORS): string {
  if (state.text === "") return "$0";
  const [whole = "", fraction] = state.text.split(".");
  return localise(fraction === undefined ? `$${grouped(whole)}` : `$${grouped(whole)}.${fraction}`, separators);
}

export function press(state: AmountInputState, key: AmountKey): AmountInputResult {
  switch (key.type) {
    case "digit":
      return appendDigit(state, key.digit);
    case "decimalSeparator":
      return appendSeparator(state);
    case "delete":
      return state.text === "" ? refuse(state) : accept(state, state.text.slice(0, -1));
  }
}

/**
 * Replaces the amount with pasted text, read with the region's separators (flows.md §7):
 * `$1,950.14` in the US, `1.950,14` where the comma is the decimal mark. Spaces and the
 * dollar sign are ignored. Leaves the amount untouched and reports a refusal when the text
 * is not an amount in that region.
 */
export function paste(state: AmountInputState, pasted: string, separators: Separators = US_SEPARATORS): AmountInputResult {
  const canonical = parseAmount(pasted, separators, state.maxIntegerDigits, state.maxFractionDigits);
  return canonical === undefined ? refuse(state) : accept(state, canonical);
}

/**
 * Canonical text (digits and at most one period) for a pasted amount, or `undefined`.
 * At most one decimal mark; grouping marks only before it, in groups of three after a
 * first group of one to three digits that does not start with zero.
 */
export function parseAmount(
  pasted: string,
  separators: Separators = US_SEPARATORS,
  maxIntegerDigits = 7,
  maxFractionDigits = 2,
): string | undefined {
  const { decimal, grouping } = separators;
  const stripped = [...pasted].filter((c) => !/\s/u.test(c) && c !== "$").join("");
  if (stripped === "" || ![...stripped].every((c) => /[0-9]/.test(c) || c === decimal || c === grouping)) return undefined;
  if (!/[0-9]/.test(stripped) || countOf(stripped, decimal) > 1) return undefined;

  const mark = stripped.indexOf(decimal);
  let whole = mark < 0 ? stripped : stripped.slice(0, mark);
  const fraction = mark < 0 ? undefined : stripped.slice(mark + 1);
  if (fraction?.includes(grouping)) return undefined;
  if (whole.includes(grouping)) {
    const [first = "", ...rest] = whole.split(grouping);
    if (first.length < 1 || first.length > 3 || first.startsWith("0") || rest.some((group) => group.length !== 3)) {
      return undefined;
    }
    whole = first + rest.join("");
  }
  whole = whole.replace(/^0+/, "") || "0";
  if (whole.length > maxIntegerDigits || (fraction?.length ?? 0) > maxFractionDigits) return undefined;
  return fraction === undefined ? whole : `${whole}.${fraction}`;
}

function appendDigit(state: AmountInputState, digit: number): AmountInputResult {
  if (!Number.isInteger(digit) || digit < 0 || digit > 9) return refuse(state);
  const { text } = state;
  const separator = text.indexOf(".");
  if (separator >= 0) {
    const fractionCount = text.length - separator - 1;
    return fractionCount < state.maxFractionDigits ? accept(state, text + digit) : refuse(state);
  }
  if (text === "0") {
    return digit === 0 ? refuse(state) : accept(state, String(digit));
  }
  return text.length < state.maxIntegerDigits ? accept(state, text + digit) : refuse(state);
}

function appendSeparator(state: AmountInputState): AmountInputResult {
  if (state.maxFractionDigits <= 0 || state.text.includes(".")) return refuse(state);
  return accept(state, state.text === "" ? "0." : `${state.text}.`);
}

function accept(state: AmountInputState, text: string): AmountInputResult {
  return { state: { ...state, text }, accepted: true };
}

function refuse(state: AmountInputState): AmountInputResult {
  return { state, accepted: false };
}

function countOf(text: string, character: string): number {
  return text.split(character).length - 1;
}

/**
 * A prefilled field whose whole value is selected (the limit price, flows.md §5 C): the first digit or
 * decimal separator replaces the value, as typing over a selection does; Delete edits it one character
 * at a time. After the first key the field is no longer selected.
 */
export function pressSelected(state: AmountInputState, key: AmountKey, selected: boolean): AmountInputResult {
  if (!selected || key.type === "delete") return press(state, key);
  return press({ ...state, text: "" }, key);
}
