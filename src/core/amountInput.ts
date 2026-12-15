import type { Decimal } from "./decimal";
import { exact } from "./decimal";
import { grouped } from "./format";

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

/** The amount as typed, with a dollar sign and thousands separators: `$0`, `$70.5`, `$1,950.14`. */
export function display(state: AmountInputState): string {
  if (state.text === "") return "$0";
  const [whole = "", fraction] = state.text.split(".");
  return fraction === undefined ? `$${grouped(whole)}` : `$${grouped(whole)}.${fraction}`;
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
 * Replaces the amount with pasted text such as `$1,950.14`, `70,5` or `1 950`.
 * Leaves the amount untouched and reports a refusal when the text is not a valid amount.
 */
export function paste(state: AmountInputState, pasted: string): AmountInputResult {
  const canonical = canonicalText(pasted);
  if (canonical === undefined) return refuse(state);
  const [whole = "", fraction] = canonical.split(".");
  if (whole.length > state.maxIntegerDigits) return refuse(state);
  if (fraction !== undefined && fraction.length > state.maxFractionDigits) return refuse(state);
  return accept(state, canonical);
}

/**
 * Reduces pasted text to digits and one period, or `undefined` when it cannot be read as an amount.
 * A period is always the decimal mark. A comma is the decimal mark too (`70,5`), except where it
 * can only be a thousands separator: when a period follows it (`1,950.14`), when it repeats
 * (`1,950,000`), or when exactly three digits follow and one to three precede it (`1,950`).
 */
export function canonicalText(pasted: string): string | undefined {
  const stripped = [...pasted].filter((c) => !/\s/u.test(c) && c !== "$").join("");
  if (stripped === "" || !/^[0-9.,]+$/.test(stripped) || !/[0-9]/.test(stripped)) return undefined;

  const periods = countOf(stripped, ".");
  const commas = countOf(stripped, ",");
  if (periods > 1) return undefined;

  let decimalMark: "." | "," | undefined;
  if (periods === 1) {
    if (stripped.slice(stripped.indexOf(".")).includes(",")) return undefined;
    decimalMark = ".";
  } else if (commas === 1) {
    const comma = stripped.indexOf(",");
    const before = stripped.slice(0, comma);
    const digitsAfter = stripped.length - comma - 1;
    const isThousands = digitsAfter === 3 && before.length >= 1 && before.length <= 3 && !before.startsWith("0");
    decimalMark = isThousands ? undefined : ",";
  }

  let whole = "";
  let fraction = "";
  let inFraction = false;
  for (const character of stripped) {
    if (character === decimalMark) {
      inFraction = true;
    } else if (/[0-9]/.test(character)) {
      if (inFraction) fraction += character;
      else whole += character;
    }
  }
  whole = whole.replace(/^0+/, "") || "0";
  return decimalMark === undefined ? whole : `${whole}.${fraction}`;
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
