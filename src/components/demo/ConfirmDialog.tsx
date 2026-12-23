"use client";

import { useEffect, useRef } from "react";
import { raised, sheetsChanged } from "./sheetStack";

/**
 * Dialog / Confirm: an opaque `bg/sheet` card over the scrim, so
 * nothing under it is legible, the same under Reduce Transparency. A modal question with two answers, the web form of the
 * iOS alert. Focus starts on the safe answer; Escape takes it. The destructive answer is not drawn in
 * Danger orange: cancelling an order is not a risk state.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  // Taken away with its screen, it does not close: it says that it has gone.
  useEffect(() => () => sheetsChanged(), []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      raised(element);
      keep.current?.focus();
    }
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-message"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className="demo-dialog m-auto w-[calc(100%-64px)] max-w-[300px] rounded-[28px] bg-transparent p-0 text-text-primary"
    >
      {open ? (
        <div className="flex flex-col gap-16 rounded-[28px] bg-bg-sheet px-16 pt-20 pb-16 text-center">
          <div className="flex flex-col gap-4">
            <h2 id="confirm-title" className="type-title-sheet">
              {title}
            </h2>
            <p id="confirm-message" className="type-body-default text-text-secondary">
              {message}
            </p>
          </div>
          <div className="flex gap-8">
            <button type="button" onClick={onConfirm} className="type-brand-button demo-chip h-[50px] flex-1 rounded-full text-text-primary">
              {confirmLabel}
            </button>
            <button ref={keep} type="button" onClick={onCancel} className="type-brand-button h-[50px] flex-1 rounded-full bg-fill-primary text-text-primary">
              {cancelLabel}
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
