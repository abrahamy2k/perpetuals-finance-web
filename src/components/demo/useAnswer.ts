"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * A write on its way: `onAnswer` runs once, `ms` after `sending` turns true. If what sent it goes away first, the
 * write does not go with it: `onLeft` hands it to the account, which finishes it and tells what became of it.
 */
export function useAnswer(sending: boolean, ms: number, onAnswer: () => void, onLeft?: () => void): void {
  const latest = useRef({ onAnswer, onLeft });
  useLayoutEffect(() => {
    latest.current = { onAnswer, onLeft };
  });
  useEffect(() => {
    if (!sending) return undefined;
    let answered = false;
    const timer = window.setTimeout(() => {
      answered = true;
      latest.current.onAnswer();
    }, ms);
    return () => {
      if (answered) return;
      window.clearTimeout(timer);
      latest.current.onLeft?.();
    };
  }, [sending, ms]);
}
