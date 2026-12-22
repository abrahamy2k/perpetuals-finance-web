"use client";

import { useEffect } from "react";
import { PRESS, pressScale, reducedMotion } from "./motion";

const TARGETS = "button, a[href]";
/** A finger this far outside what it pressed has left it. */
const DRIFT = 8;
/** On the rim, in px: the most a side gives way, and as much again for a finger that is not still. */
const RIM = 2 * PRESS.perSide;

function pressable(target: EventTarget | null): HTMLElement | undefined {
  const element = target instanceof Element ? target.closest<HTMLElement>(TARGETS) : null;
  return element && !element.matches(":disabled, [aria-disabled='true']") ? element : undefined;
}

/**
 * What it shrinks towards: its centre, or the edge the finger is on. A shrinking button would otherwise slip from
 * under a finger on its rim, and the browser would give the tap to what is behind it.
 */
function originUnder(element: HTMLElement, x: number, y: number): string {
  const box = element.getBoundingClientRect();
  const along = (at: number, start: number, end: number) => (at < start + RIM ? "0%" : at > end - RIM ? "100%" : "50%");
  return `${along(x, box.left, box.right)} ${along(y, box.top, box.bottom)}`;
}

interface Press {
  readonly element: HTMLElement;
  readonly pointer: number;
  readonly motion: Animation;
  /** What moves: the scale, or the opacity with Reduce Motion. */
  readonly property: "scale" | "opacity";
  readonly transformOrigin: string;
}

/**
 * The press, once for the whole app: what is under the finger gives way about 3 px on each side in 100 ms and comes
 * back in 200 when it is let go, when the page scrolls, or when the finger leaves it. A quick tap still gets its
 * whole way in. With Reduce Motion it dims instead. It listens at the document, so no button has to ask for it and
 * none is changed by it: it is drawn by an animation that leaves nothing behind.
 */
export function PressFeedback() {
  useEffect(() => {
    let held: Press | undefined;
    const release = () => {
      const press = held;
      held = undefined;
      if (!press) return;
      const { element, motion, property, transformOrigin } = press;
      const back = () => {
        const now = getComputedStyle(element)[property];
        motion.cancel();
        element.animate([{ transformOrigin, [property]: now === "none" ? 1 : now }, { transformOrigin }], { duration: PRESS.outMs, easing: "cubic-bezier(0.165, 0.84, 0.44, 1)" });
      };
      if (motion.playState === "running") motion.onfinish = back;
      else back();
    };
    const down = (event: PointerEvent) => {
      if (held || event.button !== 0) return;
      const element = pressable(event.target);
      if (!element || typeof element.animate !== "function") return;
      const still = reducedMotion();
      const property = still ? "opacity" : "scale";
      const to = still ? Number(getComputedStyle(element).opacity) * PRESS.dim : pressScale(element.offsetWidth, element.offsetHeight);
      const transformOrigin = originUnder(element, event.clientX, event.clientY);
      const motion = element.animate([{ transformOrigin }, { transformOrigin, [property]: to }], { duration: still ? 1 : PRESS.inMs, easing: "ease-out", fill: "forwards" });
      held = { element, pointer: event.pointerId, motion, property, transformOrigin };
    };
    const up = (event: PointerEvent) => {
      if (held?.pointer === event.pointerId) release();
    };
    const move = (event: PointerEvent) => {
      if (held?.pointer !== event.pointerId) return;
      const box = held.element.getBoundingClientRect();
      const inside = event.clientX >= box.left - DRIFT && event.clientX <= box.right + DRIFT && event.clientY >= box.top - DRIFT && event.clientY <= box.bottom + DRIFT;
      if (!inside) release();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
    // Any scroll, of the page, the column or a sheet: the gesture was not for the button.
    document.addEventListener("scroll", release, true);
    return () => {
      held?.motion.cancel();
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      document.removeEventListener("scroll", release, true);
    };
  }, []);
  return null;
}
