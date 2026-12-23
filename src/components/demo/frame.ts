"use client";

import { useSyncExternalStore } from "react";

/**
 * The demo's scroll host. At 1100 px and wider the app runs in a framed column,
 * which is its own scroll container and the containing block of its fixed layers; otherwise the window.
 */
export function frameElement(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-frame]");
}

export function scrollPosition(): number {
  const frame = frameElement();
  return frame ? frame.scrollTop : window.scrollY;
}

export function scrollToPosition(top: number): void {
  const frame = frameElement();
  if (frame) frame.scrollTo({ top });
  else window.scrollTo({ top });
}

/** The visible height and the scroll height of the host, for the banner's scroll space. */
export function scrollMetrics(): { readonly top: number; readonly view: number; readonly height: number } {
  const frame = frameElement();
  if (frame) return { top: frame.scrollTop, view: frame.clientHeight, height: frame.scrollHeight };
  return { top: window.scrollY, view: window.innerHeight, height: document.documentElement.scrollHeight };
}

/** Scrolls down just enough to show `element` above what covers the last `covered` px of the host. */
export function revealAbove(covered: number, element: Element | null): void {
  if (!element) return;
  const hidden = element.getBoundingClientRect().bottom - (hostBottom() - covered);
  if (hidden > 0) scrollToPosition(scrollPosition() + hidden);
}

/** How much of the foot of a screen is covered: read by what takes the focus on it (globals.css). */
export const FOOT_PROPERTY = "--demo-foot";

/**
 * On what covers the foot of a screen: the dock, its buttons or its keypad. Says how tall it is, as it is drawn, to
 * the ending it stands on or else to the page. One that scrolls with the screen covers nothing.
 */
export function coversFoot(element: HTMLElement | null): (() => void) | undefined {
  if (!element) return undefined;
  const host = element.closest<HTMLElement>(".demo-outcome") ?? document.documentElement;
  const measure = () => host.style.setProperty(FOOT_PROPERTY, `${element.offsetHeight}px`);
  measure();
  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
  observer?.observe(element);
  return () => {
    observer?.disconnect();
    host.style.removeProperty(FOOT_PROPERTY);
  };
}

/** The bottom edge, in viewport coordinates, of what fixed layers are placed against. */
export function hostBottom(): number {
  const frame = frameElement();
  return frame ? frame.getBoundingClientRect().bottom : window.innerHeight;
}

/** 1100 px and wider: the framed column and the context panel. */
const WIDE = "(min-width: 1100px)";

function subscribeWide(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const isWide = () => typeof window.matchMedia === "function" && window.matchMedia(WIDE).matches;

/**
 * Whether the app is in its framed column. It can change in the middle of a visit, when a window is resized
 * or a tablet is turned: whatever measures against the scroll host reads this and measures again.
 */
export function useFramed(): boolean {
  return useSyncExternalStore(subscribeWide, isWide, () => false);
}
