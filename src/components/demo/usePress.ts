"use client";

import type { KeyboardEvent } from "react";
import { useEffect, useRef } from "react";

/** The click that ends a press comes right after it. Without one by then, the press is over. */
const CLICK_AFTER_MS = 500;

interface Landing {
  readonly label: string | undefined;
  /** The finger or the key is up, and its click has not come. */
  readonly lifted: boolean;
  readonly onPressing: ((pressing: boolean) => void) | undefined;
}

/**
 * A press on a button, from the finger or the key going down to the click that ends it. The click is heard only if
 * the button still says what it said when the press began: a label that changed under the finger is another button.
 * `onPressing` tells what is on screen to stand still meanwhile.
 */
export function usePress(label: string | undefined, onClick: () => void, onPressing?: (pressing: boolean) => void) {
  const landed = useRef<Landing | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  const over = useRef(() => {
    window.clearTimeout(timer.current);
    const press = landed.current;
    landed.current = undefined;
    // Told to whoever it began for, even if the button is another by now.
    press?.onPressing?.(false);
  });
  useEffect(() => {
    const end = over.current;
    const lifted = () => {
      if (!landed.current) return;
      landed.current = { ...landed.current, lifted: true };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(end, CLICK_AFTER_MS);
    };
    window.addEventListener("pointerup", lifted);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keyup", lifted);
    window.addEventListener("blur", end);
    return () => {
      window.removeEventListener("pointerup", lifted);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keyup", lifted);
      window.removeEventListener("blur", end);
      end();
    };
  }, []);

  const begin = () => {
    // A second finger, or a key that repeats, adds nothing. After a lift it is a press of its own.
    if (landed.current && !landed.current.lifted) return;
    window.clearTimeout(timer.current);
    landed.current = { label, lifted: false, onPressing };
    onPressing?.(true);
  };
  return {
    onPointerDown: begin,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") begin();
    },
    onBlur: () => over.current(),
    onClick: () => {
      const same = landed.current === undefined || landed.current.label === label;
      if (same) onClick();
      over.current();
    },
  };
}
