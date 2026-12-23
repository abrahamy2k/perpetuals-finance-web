"use client";

import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HoldEvent, HoldState } from "@/core/holdToSend";
import { AT_REST, HOLD, holdStep } from "@/core/holdToSend";
import { useReduceMotion } from "./motion";

/** The click that ends a touch comes right after it. One that comes later is a press of its own. */
const CLICK_AFTER_MS = 500;

const isPress = (state: HoldState) => state.phase === "holding" || state.phase === "full" || state.phase === "asking";

/**
 * The write button of an order that opens in Danger. The finger holds it while it fills, and letting go cancels. A
 * tap, a key or assistive technology takes two steps instead: the first asks, the second sends, and it is heard
 * only once the same pause has passed. The rule is `holdStep` in the core; this reads the events for it. A hold or a
 * question is about one `order`: when it changes under it, the button goes back to rest.
 */
export function HoldButton({
  label,
  confirmLabel,
  disabled = false,
  order,
  onConfirm,
  onPressing,
}: {
  readonly label: string;
  readonly confirmLabel: string;
  readonly disabled?: boolean;
  /** What it would send: the same object while the figures on screen are the same. */
  readonly order?: unknown;
  readonly onConfirm: () => void;
  /** It is being held, or its question waits for an answer: the figures stand still meanwhile. */
  readonly onPressing?: ((pressing: boolean) => void) | undefined;
}) {
  const [phase, setPhase] = useState<HoldState["phase"]>("rest");
  const state = useRef<HoldState>(AT_REST);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /** The finger on the button, until it lifts. One that came to hold owns the click it brings, sent or not. */
  const pointer = useRef<{ readonly id: number; readonly at: number; readonly holds: boolean } | undefined>(undefined);
  /** When the press that a click will complete began, and when a finger that came to hold was lifted. */
  const pressed = useRef<number | undefined>(undefined);
  const lifted = useRef<number | undefined>(undefined);
  const latest = useRef({ disabled, order, onConfirm, onPressing });
  const reduce = useReduceMotion();

  const step = useCallback((event: HoldEvent) => {
    const before = state.current;
    const next = holdStep(before, event);
    state.current = next.state;
    if (next.state !== before) {
      window.clearTimeout(timer.current);
      setPhase(next.state.phase);
    }
    if (next.send && !latest.current.disabled) latest.current.onConfirm();
    if (isPress(before) !== isPress(next.state)) latest.current.onPressing?.(isPress(next.state));
  }, []);

  // Before anything else can happen: an order that can no longer be sent ends what was under way.
  useLayoutEffect(() => {
    const another = latest.current.order !== order && isPress(state.current);
    latest.current = { disabled, order, onConfirm, onPressing };
    if (disabled || another) step({ type: "changed" });
  });

  // The price can take the button away with its question on it: that press is over too.
  useEffect(
    () => () => {
      if (isPress(state.current)) latest.current.onPressing?.(false);
    },
    [],
  );

  // Each phase that passes by itself.
  useEffect(() => {
    if (phase === "holding") {
      const fill = () => {
        const now = performance.now();
        const since = state.current.phase === "holding" ? state.current.since : now;
        const left = HOLD.holdMs - (now - since);
        if (left > 0) timer.current = window.setTimeout(fill, Math.ceil(left));
        else step({ type: "filled", at: now });
      };
      fill();
    }
    // Not in the same turn: if the page was busy, the finger may have been lifted before this and not yet heard.
    if (phase === "full") timer.current = window.setTimeout(() => step({ type: "settled" }), 0);
    if (phase === "short") timer.current = window.setTimeout(() => step({ type: "hintOver" }), HOLD.hintMs);
    return () => window.clearTimeout(timer.current);
  }, [phase, step]);

  useEffect(() => {
    if (phase === "rest" || phase === "short") return undefined;
    const elsewhere = (event: Event) => {
      if (event.target instanceof Node && !button.current?.contains(event.target)) step({ type: "dismissed" });
    };
    const away = () => {
      step({ type: "lost" });
      step({ type: "dismissed" });
    };
    const hidden = () => document.visibilityState === "hidden" && away();
    document.addEventListener("pointerdown", elsewhere, true);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("blur", away);
    return () => {
      document.removeEventListener("pointerdown", elsewhere, true);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("blur", away);
    };
  }, [phase, step]);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0) return;
    // A second finger adds nothing to the one that holds.
    if (state.current.phase === "holding" || state.current.phase === "full") return;
    pressed.current = undefined;
    lifted.current = undefined;
    // The question is on the button: this press can only be its answer, and the click brings it.
    const holds = state.current.phase !== "asking";
    pointer.current = { id: event.pointerId, at: event.timeStamp, holds };
    if (!holds) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    step({ type: "down", at: event.timeStamp });
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (pointer.current?.id !== event.pointerId || !pointer.current.holds) return;
    const box = event.currentTarget.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    const inside = x >= box.left - HOLD.drift && x <= box.right + HOLD.drift && y >= box.top - HOLD.drift && y <= box.bottom + HOLD.drift;
    if (!inside) step({ type: "lost" });
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const finger = pointer.current;
    if (finger?.id !== event.pointerId) return;
    pointer.current = undefined;
    if (!finger.holds) {
      pressed.current = finger.at;
      return;
    }
    lifted.current = event.timeStamp;
    step({ type: "up", at: event.timeStamp });
  };
  const lose = (event: PointerEvent<HTMLButtonElement>) => {
    const finger = pointer.current;
    if (finger?.id !== event.pointerId) return;
    pointer.current = undefined;
    if (!finger.holds) return;
    lifted.current = event.timeStamp;
    step({ type: "lost" });
  };
  const onClick = (event: MouseEvent) => {
    const began = pressed.current ?? event.timeStamp;
    const ended = lifted.current;
    pressed.current = undefined;
    lifted.current = undefined;
    if (disabled || (ended !== undefined && event.timeStamp - ended < CLICK_AFTER_MS)) return;
    step({ type: "press", began, at: event.timeStamp });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      // A key that is kept down repeats its click: it would answer its own question.
      if (event.repeat) return event.preventDefault();
      pressed.current = event.timeStamp;
      lifted.current = undefined;
    }
    if (event.key === "Escape" && phase === "asking") {
      event.preventDefault();
      event.stopPropagation();
      step({ type: "dismissed" });
    }
  };

  const asking = phase === "asking" && !disabled;
  const holding = (phase === "holding" || phase === "full") && !disabled;
  const text = asking ? confirmLabel : phase === "short" ? "Hold until it fills" : holding && reduce ? "Keep holding" : label;
  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        data-hold={holding ? "holding" : asking ? "asking" : "rest"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={lose}
        onLostPointerCapture={lose}
        onContextMenu={(event) => event.preventDefault()}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onBlur={() => step({ type: "dismissed" })}
        className="demo-hold demo-glass type-brand-button relative h-[50px] w-full touch-none overflow-hidden rounded-full text-text-primary select-none disabled:text-text-secondary"
      >
        <i aria-hidden="true" className="demo-hold-fill absolute inset-0 origin-left bg-fill-primary" />
        <span key={asking ? "asking" : "label"} className={`relative ${asking ? "demo-hold-asking" : ""}`}>
          {text}
        </span>
      </button>
      <span role="status" className="sr-only">
        {asking ? "This position opens in Danger. Press again to confirm." : phase === "short" ? "Not sent. Hold until it fills." : ""}
      </span>
    </>
  );
}
