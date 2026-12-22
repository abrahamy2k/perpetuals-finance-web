"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Glyph } from "./Glyph";
import { reducedMotion } from "./motion";

/** Exit timing, matched to `demo-sheet-out` in globals.css. */
const EXIT_MS = 220;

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
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      delete element.dataset.leaving;
      if (!element.open) element.showModal();
      return;
    }
    const finish = () => {
      delete element.dataset.leaving;
      if (element.open) element.close();
      setMounted(false);
    };
    if (!element.open || reducedMotion()) {
      const frame = requestAnimationFrame(finish);
      return () => cancelAnimationFrame(frame);
    }
    element.dataset.leaving = "true";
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
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      className="demo-dialog m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-transparent p-0 text-text-primary"
    >
      {open || mounted ? children : null}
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
}: {
  readonly id: string;
  readonly title: string;
  readonly onClose: () => void;
  readonly dismissLabel?: string;
}) {
  return (
    <header className="relative flex h-44 shrink-0 items-center justify-center">
      <button
        type="button"
        onClick={onClose}
        aria-label={dismissLabel}
        className="demo-glass absolute top-0 left-0 flex size-44 items-center justify-center rounded-full text-icon-primary"
      >
        <Glyph icon="/app/icons/ui/x.svg" size={20} />
      </button>
      <h2 id={id} className="type-title-sheet">
        {title}
      </h2>
    </header>
  );
}

/** An inline note with the info glyph, announced politely. */
export function InlineNote({ children, tone = "neutral" }: { readonly children: ReactNode; readonly tone?: "neutral" | "danger" }) {
  return (
    <p role="status" className="demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-left text-text-secondary">
      {tone === "danger" ? <DangerGlyph /> : <Glyph icon="/app/icons/ui/info-circle.svg" size={16} className="mt-2 shrink-0" />}
      <span>{children}</span>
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

export const STALE_WRITES = "Prices delayed. Trading resumes when prices update.";

/** Under a sheet's primary while the market is Stale. */
export function StaleWrites() {
  return (
    <p role="status" className="type-wide-caption text-center text-text-secondary">
      {STALE_WRITES}
    </p>
  );
}

/** The primary button (`fill/primary`), full width, 50 px. */
export function PrimaryButton({
  disabled,
  busy,
  onClick,
  children,
}: {
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={busy}
      onClick={onClick}
      className="type-brand-button h-[50px] w-full rounded-full bg-fill-primary text-text-primary transition-colors duration-150 ease-out hover:bg-fill-primary-pressed disabled:bg-surface-glass disabled:text-text-muted"
    >
      {children}
    </button>
  );
}
