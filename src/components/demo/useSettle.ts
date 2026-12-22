"use client";

import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { frameElement, scrollPosition, scrollToPosition } from "./frame";
import { STEP_MS, reducedMotion } from "./motion";

const EASE = "cubic-bezier(0.165, 0.84, 0.44, 1)";
/** The band under the small title: what is behind it is not being read. */
const TITLE_BAND = 72;

interface Place {
  readonly top: number;
  readonly height: number;
  readonly form: string | undefined;
}

const blocksOf = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>("[data-settle]")];

/** Offsets, not boxes: they do not see a transform that is still running. */
function measure(blocks: readonly HTMLElement[]): ReadonlyMap<string, Place> {
  return new Map(blocks.map((block) => [block.dataset.settle ?? "", { top: block.offsetTop, height: block.offsetHeight, form: block.dataset.form }]));
}

/** One place over all of these. */
function spanOf(places: readonly (Place | undefined)[]): Place | undefined {
  const known = places.filter((place) => place !== undefined);
  if (known.length === 0) return undefined;
  const top = Math.min(...known.map((place) => place.top));
  return { top, height: Math.max(...known.map((place) => place.top + place.height)) - top, form: "ground" };
}

/**
 * True while a finger or a mouse button is down on `host`, and for one step after, so a tap always lands on what
 * was under it. Touch is followed by its own events: a scroll cancels the pointer while the finger is still down.
 */
export function usePressed(host: RefObject<HTMLElement | null>): boolean {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    let release: number | undefined;
    const inside = (event: Event) => event.target instanceof Node && host.current?.contains(event.target) === true;
    const down = (event: Event) => {
      if (!inside(event)) return;
      window.clearTimeout(release);
      setPressed(true);
    };
    const up = () => {
      window.clearTimeout(release);
      release = window.setTimeout(() => setPressed(false), STEP_MS);
    };
    const pointerDown = (event: PointerEvent) => event.pointerType !== "touch" && down(event);
    const pointerUp = (event: PointerEvent) => event.pointerType !== "touch" && up();
    const touchEnd = (event: TouchEvent) => event.touches.length === 0 && up();
    const passive = { passive: true } as const;
    window.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", pointerUp);
    window.addEventListener("touchstart", down, passive);
    window.addEventListener("touchend", touchEnd, passive);
    window.addEventListener("touchcancel", touchEnd, passive);
    return () => {
      window.clearTimeout(release);
      window.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", pointerUp);
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchend", touchEnd);
      window.removeEventListener("touchcancel", touchEnd);
    };
  }, [host]);
  return pressed;
}

/**
 * Moves the blocks of `host` to their new places over the 240 ms step when `signature` changes. The layout is
 * final at once and only transforms move, so nothing else is laid out again. Each block is named by `data-settle`;
 * one with a `data-form` that changed also opens to its new height. If the reader has scrolled into or past the
 * list, the scroll goes with the change, so the block they are reading stays where it is.
 */
export function useSettle(host: RefObject<HTMLElement | null>, signature: string): void {
  const places = useRef<ReadonlyMap<string, Place>>(new Map());
  const last = useRef(signature);
  // A new width, or a font that arrives, moves the blocks with no commit of ours.
  useEffect(() => {
    const element = host.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      places.current = measure(blocksOf(element));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [host]);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const blocks = blocksOf(element);
    const before = places.current;
    const now = measure(blocks);
    places.current = now;
    if (last.current === signature) return;
    last.current = signature;

    const hostTop = frameElement()?.getBoundingClientRect().top ?? 0;
    const readFrom = hostTop + TITLE_BAND - element.getBoundingClientRect().top;
    const first = Math.min(...[...before.values()].map((place) => place.top));
    let scrolled = 0;
    if (first < readFrom) {
      const reading = [...before].find(([key, place]) => place.top + place.height > readFrom && now.get(key)?.form === place.form && now.has(key));
      const after = reading && now.get(reading[0]);
      if (reading && after && after.top !== reading[1].top) {
        const from = scrollPosition();
        scrollToPosition(from + after.top - reading[1].top);
        scrolled = scrollPosition() - from;
      }
    }

    if (reducedMotion() || typeof element.animate !== "function") return;
    // A card that became a row joins the rows' ground, so the ground starts from where the card stood.
    const joined = [...now].flatMap(([key, place]) => {
      const was = before.get(key);
      return place.form === "row" && was?.form === "card" ? [was] : [];
    });
    const timing = { duration: STEP_MS, easing: EASE };
    for (const block of blocks) {
      const key = block.dataset.settle ?? "";
      const to = now.get(key);
      if (!to) continue;
      const from = block.dataset.form === "ground" ? spanOf([before.get(key), ...joined]) : before.get(key);
      for (const running of block.getAnimations({ subtree: true })) running.cancel();
      if (!from) {
        // A new row of History comes with its heading. The result of a close shows once the rows above have made way.
        const heading = key.startsWith("history ") ? before.get("history") : undefined;
        const headed = now.get("history");
        if (heading && headed) {
          block.animate([{ transform: `translateY(${heading.top - headed.top + scrolled}px)` }, { transform: "none" }], timing);
          if (block.dataset.arriving !== undefined) block.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: STEP_MS / 2, easing: "ease-out", fill: "backwards" });
        } else block.animate([{ opacity: 0 }, { opacity: 1 }], timing);
        continue;
      }
      const y = from.top - to.top + scrolled;
      const changed = from.form !== to.form;
      if (block.dataset.form === "ground") {
        // The rows' own ground: it is behind them and holds nothing, so its height can follow. Not its place in
        // the grid: that would stretch the rows over it.
        if (y !== 0 || from.height !== to.height) {
          block.firstElementChild?.animate([{ transform: `translateY(${y}px)`, height: `${from.height}px` }, { transform: "none", height: `${to.height}px` }], timing);
        }
        continue;
      }
      if (y !== 0 || changed) {
        block.animate([{ transform: `translateY(${y}px)`, zIndex: changed ? 2 : 1 }, { transform: "none", zIndex: changed ? 2 : 1 }], timing);
      }
      if (!changed) continue;
      if (to.height > from.height) {
        block.firstElementChild?.animate(
          [{ clipPath: `inset(0 0 ${to.height - from.height}px 0 round 20px)` }, { clipPath: "inset(0 0 0 0 round 20px)" }],
          timing,
        );
      }
      for (const part of block.querySelectorAll("[data-new-form]")) part.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    }
  });
}
