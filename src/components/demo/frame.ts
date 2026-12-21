/**
 * The demo's scroll host. At 1100 px and wider the app runs in a framed column (flows.md §5 P, v2.6),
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

/** The bottom edge, in viewport coordinates, of what fixed layers are placed against. */
export function hostBottom(): number {
  const frame = frameElement();
  return frame ? frame.getBoundingClientRect().bottom : window.innerHeight;
}
