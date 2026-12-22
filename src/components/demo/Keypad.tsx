import type { KeyboardEvent } from "react";
import type { AmountKey } from "@/core/amountInput";
import { Glyph } from "./Glyph";

const KEYS: ReadonlyArray<{ readonly key: AmountKey; readonly label: string; readonly letters?: string }> = [
  { key: { type: "digit", digit: 1 }, label: "1" },
  { key: { type: "digit", digit: 2 }, label: "2", letters: "ABC" },
  { key: { type: "digit", digit: 3 }, label: "3", letters: "DEF" },
  { key: { type: "digit", digit: 4 }, label: "4", letters: "GHI" },
  { key: { type: "digit", digit: 5 }, label: "5", letters: "JKL" },
  { key: { type: "digit", digit: 6 }, label: "6", letters: "MNO" },
  { key: { type: "digit", digit: 7 }, label: "7", letters: "PQRS" },
  { key: { type: "digit", digit: 8 }, label: "8", letters: "TUV" },
  { key: { type: "digit", digit: 9 }, label: "9", letters: "WXYZ" },
  { key: { type: "decimalSeparator" }, label: "." },
  { key: { type: "digit", digit: 0 }, label: "0" },
  { key: { type: "delete" }, label: "Delete" },
];

/**
 * The amount keypad: digits, the decimal point and delete, with the letters of the system keypad under the
 * digits. The letters are drawn only: a key's name is its digit.
 */
export function Keypad({ onPress }: { readonly onPress: (key: AmountKey) => void }) {
  return (
    <div role="group" aria-label="Keypad" className="grid grid-cols-3 gap-8">
      {KEYS.map(({ key, label, letters }) => (
        <button
          key={label}
          type="button"
          onClick={() => onPress(key)}
          aria-label={key.type === "delete" ? "Delete" : key.type === "decimalSeparator" ? "Decimal point" : undefined}
          className={`flex h-48 flex-col items-center justify-center rounded-[10px] text-text-primary ${key.type === "digit" ? "demo-key" : ""}`}
        >
          {key.type === "delete" ? (
            <Glyph icon="/app/icons/ui/backspace.svg" size={22} />
          ) : (
            <>
              <span className="text-[24px] leading-[28px]">{label}</span>
              {letters ? (
                // The tracking adds a space after the last letter; the indent balances it.
                <span aria-hidden="true" className="type-keypad-letters indent-[0.15em] text-keypad-letters">
                  {letters}
                </span>
              ) : null}
            </>
          )}
        </button>
      ))}
    </div>
  );
}

/** Digits, the decimal point (either mark) and Backspace, as keypad keys. Other keys keep their meaning. */
export function keypadKey(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">): AmountKey | undefined {
  if (event.metaKey || event.ctrlKey || event.altKey) return undefined;
  if (/^[0-9]$/.test(event.key)) return { type: "digit", digit: Number(event.key) };
  if (event.key === "." || event.key === ",") return { type: "decimalSeparator" };
  if (event.key === "Backspace") return { type: "delete" };
  return undefined;
}

/** A physical key typed anywhere on a screen with a keypad, except into a text field or onto a button. */
export function keypadKeyFromEvent(event: KeyboardEvent<HTMLElement>): AmountKey | undefined {
  if (event.target instanceof HTMLButtonElement && (event.key === "Enter" || event.key === " ")) return undefined;
  if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return undefined;
  return keypadKey(event);
}
