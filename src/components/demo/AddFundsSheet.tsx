"use client";

import { useEffect, useState } from "react";
import type { AddFundsOutcome } from "@/core/addFunds";
import { ADD_FUNDS_PRESETS, AVAILABLE_CAP, checkAddFunds } from "@/core/addFunds";
import type { Decimal } from "@/core/decimal";
import { dollars } from "@/core/format";
import { InlineNote, PrimaryButton, SheetDialog, SheetHeader } from "./Sheet";

/** How long the simulated credit takes. Nothing real moves. */
const ADDING_MS = 900;

/** "$1,000" for a whole amount, as on the preset chips and the button. */
function wholeDollars(amount: Decimal): string {
  return dollars(amount).replace(/\.00$/, "");
}

export interface AddFundsSheetProps {
  readonly open: boolean;
  readonly available: Decimal;
  /** The answer the next try gets. A retry in the same sheet always goes through. */
  readonly outcome: AddFundsOutcome;
  /** Told when a try fails, so a forced failure is used once per visit. */
  readonly onFailed?: (() => void) | undefined;
  readonly onAdded: (amount: Decimal) => void;
  /** No answer: the credit becomes a pending write in Wallet (flows.md §6, v2.5). */
  readonly onUnknown?: ((amount: Decimal) => void) | undefined;
  readonly onViewWallet?: (() => void) | undefined;
  readonly onClose: () => void;
}

/** W2 Add funds (Figma 1587:6152): presets, the available after, one button. Opens over Home or the ticket. */
export function AddFundsSheet({ open, available, outcome, onFailed, onAdded, onUnknown, onViewWallet, onClose }: AddFundsSheetProps) {
  return (
    <SheetDialog open={open} labelledBy="add-funds-title" onClose={onClose}>
      <AddFundsBody
        available={available}
        outcome={outcome}
        onFailed={onFailed}
        onAdded={onAdded}
        onUnknown={onUnknown}
        onViewWallet={onViewWallet}
        onClose={onClose}
      />
    </SheetDialog>
  );
}

type Phase = "idle" | "adding" | "failed" | "unknown";

function AddFundsBody({ available, outcome, onFailed, onAdded, onUnknown, onViewWallet, onClose }: Omit<AddFundsSheetProps, "open">) {
  // No preset is chosen for the person (flows.md §5 H): the button waits for an amount.
  const [amount, setAmount] = useState<Decimal | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("idle");
  const [attempt, setAttempt] = useState(0);
  const check = amount === undefined ? undefined : checkAddFunds(amount, available);

  useEffect(() => {
    if (phase !== "adding") return;
    const timer = window.setTimeout(() => {
      if (attempt === 0 && outcome === "unknown" && amount !== undefined) {
        setPhase("unknown");
        onFailed?.();
        onUnknown?.(amount);
        return;
      }
      if (attempt === 0 && outcome === "failed") {
        setPhase("failed");
        onFailed?.();
        return;
      }
      if (amount !== undefined) onAdded(amount);
      onClose();
    }, ADDING_MS);
    return () => window.clearTimeout(timer);
    // The amount is fixed while adding; only the phase and the attempt start a credit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, attempt]);

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="demo-sheet demo-glass-card mx-auto mb-8 flex w-[calc(100%-16px)] max-w-[386px] flex-col gap-24 rounded-[38px] px-16 pt-16 pb-24">
        <SheetHeader id="add-funds-title" title="Add funds" onClose={onClose} />
        <div className="flex flex-col items-center gap-4">
          <p className="type-wide-balance text-text-primary" aria-live="polite">
            {amount === undefined ? "$0" : wholeDollars(amount)}
          </p>
          <p className="type-wide-caption text-text-secondary">
            {check?.type === "valid" ? `Available after adding ${dollars(check.availableAfter)}` : `${dollars(available)} available`}
          </p>
        </div>
        <div role="group" aria-label="Amount" className="flex justify-center gap-8">
          {ADD_FUNDS_PRESETS.map((preset) => {
            const selected = amount !== undefined && preset.equals(amount);
            return (
              <button
                key={preset.toString()}
                type="button"
                aria-pressed={selected}
                disabled={phase === "adding" || phase === "unknown"}
                onClick={() => {
                  setAmount(preset);
                  if (phase === "failed") setPhase("idle");
                }}
                className={`type-label-chip h-44 min-w-[72px] rounded-full px-16 ${selected ? "bg-text-primary text-bg-canvas" : "demo-chip text-text-primary"}`}
              >
                {wholeDollars(preset)}
              </button>
            );
          })}
        </div>
        {check?.type === "limitReached" ? (
          <InlineNote>{`Available can be at most ${dollars(AVAILABLE_CAP)}. You can add up to ${dollars(check.room)}.`}</InlineNote>
        ) : null}
        {phase === "failed" ? <InlineNote>Not added. Nothing was charged. Try again.</InlineNote> : null}
        {phase === "unknown" ? (
          <>
            <InlineNote>We could not confirm this. The funds may have been added. Checking your balance.</InlineNote>
            <p className="type-wide-caption -mt-12 text-center text-text-secondary">You can close this. It stays in Wallet as Pending until it clears.</p>
            <PrimaryButton onClick={onViewWallet ?? onClose}>{onViewWallet ? "View wallet" : "Done"}</PrimaryButton>
          </>
        ) : null}
        {phase === "unknown" ? null : <PrimaryButton
          disabled={check?.type !== "valid" || phase === "adding"}
          busy={phase === "adding"}
          onClick={() => {
            if (phase === "failed") setAttempt((n) => n + 1);
            setPhase("adding");
          }}
        >
          {amount === undefined
            ? "Add funds"
            : phase === "adding"
              ? `Adding ${wholeDollars(amount)}…`
              : phase === "failed"
                ? "Try again"
                : `Add ${wholeDollars(amount)}`}
        </PrimaryButton>}
      </section>
    </div>
  );
}
