"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WriteAnswer } from "@/core/orderAnswer";

export type WritePhase = "idle" | "submitting" | "rejected" | "unknown";

const ANSWER_MS = 1000;
const LOOKUP_MS = 3000;

/**
 * A simulated write to the venue (close, add margin): submitting, then done, rejected (nothing
 * changed, Try again) or unknown (no retry; it resolves as done a moment later). The forced answer
 * applies to the first submit only; a retry goes through. `onDone` returns false when the write no longer
 * fits the account as the answer comes: nothing changed, and the form is back.
 */
export function useWrite(answer: WriteAnswer, onDone: () => boolean, onAnswered: () => void, onUnknown?: () => void) {
  const [phase, setPhase] = useState<WritePhase>("idle");
  const tried = useRef(false);
  const done = useRef(onDone);
  const unknown = useRef(onUnknown);
  useLayoutEffect(() => {
    done.current = onDone;
    unknown.current = onUnknown;
  });

  useEffect(() => {
    if (phase === "submitting") {
      const timer = window.setTimeout(() => {
        const next = tried.current ? "done" : answer;
        tried.current = true;
        onAnswered();
        if (next !== "done") setPhase(next);
        else if (!done.current()) setPhase("idle");
      }, ANSWER_MS);
      return () => window.clearTimeout(timer);
    }
    // With an account to hold it, an unknown write becomes a pending write there.
    if (phase === "unknown" && unknown.current) {
      unknown.current();
      return undefined;
    }
    if (phase === "unknown") {
      const timer = window.setTimeout(() => {
        if (!done.current()) setPhase("idle");
      }, LOOKUP_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
    // Only a change of phase starts a timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  return { phase, submit: () => setPhase("submitting"), reset: () => setPhase("idle") };
}
