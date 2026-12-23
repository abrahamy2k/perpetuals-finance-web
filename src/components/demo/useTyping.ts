"use client";

import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import type { AmountKey } from "@/core/amountInput";
import { keypadKey } from "./Keypad";
import { isInFront } from "./sheetStack";

const isField = (target: EventTarget | null) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable);

/**
 * A real keyboard on a screen with an amount: a digit writes it from the first frame, wherever the focus is, and a
 * paste is read as an amount. Never while a field has the focus, nor from under a sheet. Give the ref to the screen or
 * to the sheet's own content.
 */
export function useTyping<T extends HTMLElement>(onKey: (key: AmountKey) => void, onPaste: (text: string) => void): RefObject<T | null> {
  const root = useRef<T>(null);
  const latest = useRef({ onKey, onPaste });
  useLayoutEffect(() => {
    latest.current = { onKey, onPaste };
  });
  useEffect(() => {
    const heard = (event: Event) => !event.defaultPrevented && !isField(event.target) && isInFront(root.current);
    const keydown = (event: KeyboardEvent) => {
      const key = keypadKey(event);
      if (!key || !heard(event)) return;
      event.preventDefault();
      latest.current.onKey(key);
    };
    const paste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData("text");
      if (!text || !heard(event)) return;
      event.preventDefault();
      latest.current.onPaste(text);
    };
    document.addEventListener("keydown", keydown);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("paste", paste);
    };
  }, []);
  return root;
}
