"use client";

import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Glyph } from "./Glyph";
import { reducedMotion } from "./motion";
import { raised, sending as sendingStarted, sheetsChanged } from "./sheetStack";
import { usePress } from "./usePress";

/** Whether the last thing the person used was the keyboard: what decides if an opening sheet shows a focus ring. */
let byKeyboard = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => (byKeyboard = true), true);
  window.addEventListener("pointerdown", () => (byKeyboard = false), true);
}

/**
 * Opens a sheet on its top. Opening puts the focus on the first control while the sheet is still below the
 * edge, on its way up, and the browser scrolls the dialog down to follow it: a sheet taller than the screen
 * then opened on its bottom, with its title cut.
 * Opened by a finger or the mouse, no control keeps the focus, so none shows a focus ring nobody asked for; Tab
 * goes on from the top of the sheet. Opened from the keyboard, the focus stays where it landed, with its ring.
 */
export function openSheet(element: HTMLDialogElement): void {
  if (element.open) return;
  element.showModal();
  raised(element);
  element.scrollTop = 0;
  // The second tap of a quick double one lands on the backdrop of what the first one opened: it closes nothing.
  const early = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.parentElement === element) event.stopPropagation();
  };
  element.addEventListener("click", early, true);
  window.setTimeout(() => element.removeEventListener("click", early, true), EARLY_MS);
  if (!byKeyboard && document.activeElement instanceof HTMLElement && element.contains(document.activeElement)) document.activeElement.blur();
}

/** For how long a sheet that has just opened is not closed by a tap on its backdrop. */
const EARLY_MS = 300;

/** Exit timing, matched to `demo-sheet-out` in globals.css. */
const EXIT_MS = 220;

interface Lock {
  readonly set: (sending: boolean) => void;
  readonly held: () => boolean;
}
const SheetLock = createContext<Lock>({ set: () => undefined, held: () => false });

/** The way out for a sheet's own button and backdrop: it waits while what the sheet sent has no answer. */
export function useLeave(onClose: () => void): () => void {
  const lock = useContext(SheetLock);
  return () => {
    if (!lock.held()) onClose();
  };
}

/** While what a sheet sent is on its way the sheet stays: the button, Escape and the backdrop wait for the answer. */
export function useSending(sending: boolean, onClose: () => void): () => void {
  const lock = useContext(SheetLock);
  useLayoutEffect(() => {
    if (!sending) return undefined;
    lock.set(true);
    const release = sendingStarted();
    return () => {
      lock.set(false);
      release();
    };
  }, [lock, sending]);
  return useLeave(onClose);
}

/**
 * A modal sheet on the native dialog element: focus moves in and is kept there, Escape closes, the
 * page behind is inert, and the backdrop dims it. Content mounts only while open, so each opening
 * starts fresh. To close from inside, set `open` to false; Escape reports through `onClose`. Closing
 * plays the exit (the sheet settles down, the backdrop fades) before the dialog closes; with Reduce
 * Motion it closes at once.
 */
export function SheetDialog({
  open,
  labelledBy,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly labelledBy: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Content stays mounted through the exit, then unmounts once the dialog has closed.
  const locked = useRef(false);
  const [lock] = useState<Lock>(() => ({
    set: (sending) => {
      locked.current = sending;
    },
    held: () => locked.current,
  }));
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  // Taken away with its screen, it does not close: it says that it has gone.
  useEffect(() => () => sheetsChanged(), []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      delete element.dataset.leaving;
      openSheet(element);
      return;
    }
    const finish = () => {
      delete element.dataset.leaving;
      if (element.open) element.close();
      setMounted(false);
    };
    if (element.open) {
      element.dataset.leaving = "true";
      sheetsChanged();
    }
    if (!element.open || reducedMotion()) {
      const frame = requestAnimationFrame(finish);
      return () => cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(finish, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        // Escape: run the same exit as every other close instead of the native instant one.
        event.preventDefault();
        if (!locked.current) onClose();
      }}
      onClose={() => {
        if (!open) return;
        // A second Escape closes a dialog whatever the first was told. With a write on its way it opens again.
        if (locked.current && dialog.current) openSheet(dialog.current);
        else onClose();
      }}
      className="demo-dialog m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-transparent p-0 text-text-primary"
    >
      <SheetLock.Provider value={lock}>{open || mounted ? children : null}</SheetLock.Provider>
    </dialog>
  );
}

/**
 * The sheet's toolbar: a glass button that leaves the sheet, and the centred title. The button is named
 * "Close", except on a sheet whose own action is called Close: there it says what it does, "Cancel".
 */
export function SheetHeader({
  id,
  title,
  onClose,
  dismissLabel = "Close",
  sending = false,
}: {
  readonly id: string;
  readonly title: string;
  readonly onClose: () => void;
  readonly dismissLabel?: string;
  /** What the sheet sent has no answer yet: it cannot be left. */
  readonly sending?: boolean;
}) {
  return (
    // At the largest text the title goes under the buttons, on the left: beside them it would run into both.
    <header className="relative flex h-44 shrink-0 items-center justify-center max-[240px]:h-auto max-[240px]:justify-start max-[240px]:pt-56">
      <button
        type="button"
        onClick={onClose}
        aria-label={dismissLabel}
        aria-disabled={sending || undefined}
        className="demo-glass absolute top-0 left-0 flex size-44 items-center justify-center rounded-full text-icon-primary aria-disabled:text-text-muted"
      >
        <Glyph icon="/app/icons/ui/x.svg" size={20} />
      </button>
      <h2 id={id} className="type-title-sheet">
        {title}
      </h2>
    </header>
  );
}

/** A figure is one word: a line never breaks after its sign. What has spaces may break at them. */
export const wholeFigure = (text: string): string => (text.includes(" ") ? "" : "whitespace-nowrap");

/** An inline note with the info glyph, announced politely. */
export function InlineNote({ children, tone = "neutral" }: { readonly children: ReactNode; readonly tone?: "neutral" | "danger" }) {
  return (
    <p role="status" className="demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-left text-text-secondary">
      {tone === "danger" ? <DangerGlyph /> : <Glyph icon="/app/icons/ui/info-circle.svg" size={16} className="mt-2 shrink-0" />}
      {/* A warning of two sentences gives each its line. */}
      <span className={tone === "danger" ? "text-balance whitespace-pre-line" : undefined}>{children}</span>
    </p>
  );
}

export function DangerGlyph({ className = "mt-2 shrink-0" }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true" className={className}>
      <path d="M8 1.6l7 12.4H1z" fill="var(--color-risk-danger)" />
      <path d="M8 6v4" stroke="var(--color-bg-canvas)" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={8} cy={12} r={0.9} fill="var(--color-bg-canvas)" />
    </svg>
  );
}

export const STALE_WRITES = "Prices delayed. Trading is paused.";

/** Under a sheet's primary while the market is Stale. */
export function StaleWrites() {
  return (
    <p role="status" className="type-wide-caption text-center text-text-secondary">
      {STALE_WRITES}
    </p>
  );
}

/** The value as it was when the press began, until it is over. */
export function useStill<T>(value: T, pressing: boolean): T {
  const [kept, setKept] = useState(value);
  if (!pressing && kept !== value) setKept(value);
  return pressing ? kept : value;
}

/** The primary button (`fill/primary`), full width, 50 px. */
export function PrimaryButton({
  disabled,
  busy,
  held = false,
  onClick,
  onPressing,
  children,
}: {
  /** It takes the place of a button that was held until it filled. */
  readonly held?: boolean;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly onClick: () => void;
  /** A press has begun, or is over: the figures it acts on stand still between the two. */
  readonly onPressing?: ((pressing: boolean) => void) | undefined;
  readonly children: ReactNode;
}) {
  const press = usePress(typeof children === "string" ? children : undefined, onClick, onPressing);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={busy}
      {...press}
      className={`type-brand-button h-[50px] w-full rounded-full bg-fill-primary text-text-primary transition-colors duration-150 ease-out hover:bg-fill-primary-pressed disabled:bg-surface-glass disabled:text-text-secondary ${held ? "demo-held" : ""}`}
    >
      {children}
    </button>
  );
}
