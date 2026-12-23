"use client";

import type { PendingWrite } from "@/core/pending";
import { duplicateCheck, duplicateSendNotice } from "@/core/pending";
import { useEffect, useRef, useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountKey } from "@/core/amountInput";
import type { Decimal } from "@/core/decimal";
import { ZERO } from "@/core/decimal";
import { fixed } from "@/core/format";
import { dollars } from "@/core/format";
import type { SendOutcome } from "@/core/send";
import {
  SEND_MINIMUM,
  SEND_NETWORK,
  SEND_NETWORK_FEE,
  checkSendAddress,
  checkSendAmount,
  maxSend,
  normaliseAddress,
  sendReview,
  shortAddress,
} from "@/core/send";
import { EndingActions, EndingContent, EndingScreen } from "./Ending";
import { fittingSize } from "./fittingSize";
import { Glyph } from "./Glyph";
import { Keypad } from "./Keypad";
import { InlineNote, PrimaryButton, SheetDialog, useSending, wholeFigure } from "./Sheet";
import { useAnswer } from "./useAnswer";
import { useTyping } from "./useTyping";

type Step = "amount" | "address" | "review" | "sending" | SendOutcome;

/** How long the simulated network takes to answer. Nothing leaves the device. */
const SENDING_MS = 1200;


export interface SendSheetProps {
  readonly open: boolean;
  readonly available: Decimal;
  /** The answer the simulated network gives the first time. A retry always goes through. */
  readonly outcome: SendOutcome;
  readonly onClose: () => void;
  readonly onSent: (total: Decimal, address: string) => void;
  /** Told when a send does not go through, so a forced outcome is used once per visit. */
  readonly onNotSent?: (() => void) | undefined;
  /** No answer: the send becomes a pending write in Wallet, holding the amount and the fee. */
  readonly onUnknown?: ((amount: Decimal, fee: Decimal, address: string) => void) | undefined;
  /** Sends still being checked: the same amount to the same address is blocked. */
  readonly pendingWrites?: readonly PendingWrite[] | undefined;
  readonly onViewWallet?: (() => void) | undefined;
  /** Opens Add funds over this sheet, when there is nothing to send. */
  readonly onAddFunds?: (() => void) | undefined;
}

/** Send USDC: amount, address, review, then one of four outcomes. */
export function SendSheet({ open, available, outcome, onClose, onSent, onNotSent, onUnknown, pendingWrites, onViewWallet, onAddFunds }: SendSheetProps) {
  return (
    <SheetDialog open={open} labelledBy="send-title" onClose={onClose}>
      <SendFlow
        available={available}
        outcome={outcome}
        onClose={onClose}
        onSent={onSent}
        onNotSent={onNotSent}
        onUnknown={onUnknown}
        pendingWrites={pendingWrites}
        onViewWallet={onViewWallet}
        onAddFunds={onAddFunds}
      />
    </SheetDialog>
  );
}

const ENDING_NOTE = {
  notSent: "Nothing was charged.\nCheck your connection.",
  rejected: "The network did not accept it.\nNothing was charged.",
  unknown: "It may have been sent. Follow it in Wallet.",
} as const;

function SendFlow({ available, outcome, onClose, onSent, onNotSent, onUnknown, pendingWrites = [], onViewWallet, onAddFunds }: Omit<SendSheetProps, "open">) {
  const [step, setStep] = useState<Step>("amount");
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  const [address, setAddress] = useState("");
  const [attempt, setAttempt] = useState(0);
  // The balance as it is now: a limit can fill, or a late write clear, while this is open.
  const latest = useRef(available);
  useEffect(() => {
    latest.current = available;
  });

  const value = AmountInput.value(amount);
  const amountCheck = checkSendAmount(value, available);
  const maximum = maxSend(available);
  const isMax = value !== undefined && value.equals(maximum);
  const review = value === undefined ? undefined : sendReview(value, available);
  // If the balance no longer covers the amount before it is sent, the amount step comes back and says so.
  if ((step === "address" || step === "review") && amountCheck !== "valid") setStep("amount");

  useAnswer(
    step === "sending",
    SENDING_MS,
    () => {
      if (checkSendAmount(value, latest.current) !== "valid") {
        setStep("amount");
        return;
      }
      const result = attempt === 0 ? outcome : "sent";
      if (result === "sent" && review) onSent(review.total, normaliseAddress(address));
      else onNotSent?.();
      if (result === "unknown" && review) onUnknown?.(review.amount, review.fee, normaliseAddress(address));
      setStep(result);
    },
    () => review && onUnknown?.(review.amount, review.fee, normaliseAddress(address)),
  );
  const leave = useSending(step === "sending", onClose);

  function press(key: AmountKey) {
    setAmount((current) => AmountInput.press(current, key).state);
  }

  // Only the first step has an amount to write.
  const root = useTyping<HTMLElement>(
    (key) => step === "amount" && press(key),
    (text) => step === "amount" && setAmount((current) => AmountInput.paste(current, text).state),
  );

  const ending = step === "sent" || step === "notSent" || step === "rejected" || step === "unknown" ? step : undefined;
  if (ending && review) {
    const retry = () => {
      setAttempt((n) => n + 1);
      setStep("sending");
    };
    const failed = ending === "notSent" || ending === "rejected";
    return (
      <EndingScreen>
        <EndingContent
          titleId="send-title"
          words={{
            title: ending === "sent" ? "USDC sent" : ending === "unknown" ? "No answer yet" : "Not sent",
            figure: dollars(review.amount),
            // An amount that did not leave is quiet; one that may have is not.
            tone: failed ? "quiet" : "plain",
            lines: ["to", shortAddress(address)],
            rows:
              ending === "sent"
                ? [
                    ["Network fee", dollars(review.fee)],
                    ["Total", dollars(review.total)],
                    ["Available", dollars(available)],
                  ]
                : [],
            notes: ending === "sent" ? [] : [ENDING_NOTE[ending]],
          }}
        />
        {ending === "unknown" && onViewWallet ? (
          <EndingActions done={{ label: "View wallet", onClick: onViewWallet }} />
        ) : (
          <EndingActions done={{ label: "Done", onClick: onClose }} primary={failed ? { label: "Try again", onClick: retry } : undefined} />
        )}
      </EndingScreen>
    );
  }

  const addressCheck = checkSendAddress(address);
  const duplicate =
    addressCheck === "valid" && value !== undefined && duplicateCheck(pendingWrites, { kind: "send", amount: value, address: normaliseAddress(address) }) === "blocked";

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && leave()}>
      <section
        ref={root}
        className="demo-sheet demo-glass-card mx-auto mb-8 flex w-[calc(100%-16px)] max-w-[386px] flex-col gap-24 rounded-[38px] px-16 pt-16 pb-24">
        <header className="relative flex h-44 items-center justify-center max-[240px]:h-auto max-[240px]:justify-start max-[240px]:pt-56">
          <button
            type="button"
            onClick={leave}
            aria-label="Close"
            aria-disabled={step === "sending" || undefined}
            className="demo-glass absolute top-0 left-0 flex size-44 items-center justify-center rounded-full text-icon-primary aria-disabled:text-text-muted"
          >
            <Glyph icon="/app/icons/ui/x.svg" size={20} />
          </button>
          <h2 id="send-title" className="type-title-sheet">
            {step === "amount" || step === "address" ? "Send USDC" : "Review"}
          </h2>
        </header>

        {step === "amount" && maximum.isZero() && onAddFunds ? (
          <div className="flex flex-col gap-24">
            <p role="status" className="type-body-default py-24 text-center text-text-secondary">
              Nothing available to send.
            </p>
            <PrimaryButton onClick={onAddFunds}>Add funds</PrimaryButton>
          </div>
        ) : step === "amount" ? (
          <div className="flex flex-col gap-24">
            <div className="@container flex flex-col items-center gap-4">
              <output aria-live="polite" aria-label={`Amount ${AmountInput.display(amount)}`} className="type-wide-balance text-text-primary" style={{ fontSize: fittingSize(AmountInput.display(amount), 0) }}>
                {AmountInput.display(amount)}
              </output>
              <p className="type-wide-caption text-text-secondary">{dollars(available)} available</p>
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                aria-pressed={isMax}
                onClick={() => setAmount((current) => AmountInput.fill(current, fixed(maximum, 2, false)))}
                className={`type-wide-caption h-28 rounded-full px-16 ${isMax ? "bg-brand-accent text-bg-canvas" : "demo-glass text-text-primary"}`}
              >
                Max
              </button>
            </div>
            {amountCheck === "aboveAvailable" || isMax ? (
              <InlineNote>
              {amountCheck === "aboveAvailable"
                ? `You can send up to ${dollars(maximum)}, plus a ${dollars(SEND_NETWORK_FEE)} network fee.`
                : `Plus a ${dollars(SEND_NETWORK_FEE)} network fee.`}
              </InlineNote>
            ) : null}
            {amountCheck === "belowMinimum" ? <InlineNote>{`The smallest send is ${dollars(SEND_MINIMUM)}.`}</InlineNote> : null}
            <PrimaryButton disabled={amountCheck !== "valid"} onClick={() => setStep("address")}>
              Continue
            </PrimaryButton>
            <Keypad onPress={press} />
          </div>
        ) : null}

        {step === "address" && review ? (
          <div className="flex flex-col gap-16">
            <p className="type-wide-caption text-center text-text-secondary">
              {dollars(review.amount)}
            </p>
            <div className="flex flex-col gap-8">
              <label htmlFor="send-address" className="type-wide-caption text-text-secondary">
                Arbitrum address
              </label>
              <textarea
                id="send-address"
                rows={2}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="Paste or type an address"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                aria-invalid={addressCheck === "invalid"}
                aria-describedby="send-address-status"
                className="type-body-default demo-field-input min-h-[60px] resize-none rounded-[16px] px-16 py-12 break-all text-text-primary placeholder:text-text-muted"
              />
              <p id="send-address-status" aria-live="polite" className={`type-wide-caption empty:hidden ${addressCheck === "invalid" ? "text-text-loss" : "text-text-secondary"}`}>
                {addressCheck === "invalid"
                  ? "Not a valid Arbitrum address."
                  : addressCheck === "valid" ? (
                      // Its absence says it to the eye; it is still said to a screen reader.
                      <span className="sr-only">Valid address</span>
                    ) : (
                      ""
                    )}
              </p>
            </div>
            <PasteButton onPaste={setAddress} />
            <p className="type-wide-caption demo-note rounded-[16px] px-16 py-12 text-text-secondary">
              Send only to an address that accepts USDC on Arbitrum, or the funds can be lost. Sends cannot be reversed.
            </p>
            {duplicate ? (
              <p role="status" className="type-wide-caption demo-note rounded-[16px] px-16 py-12 text-text-secondary">
                {duplicateSendNotice(value ?? ZERO, shortAddress(address))}
              </p>
            ) : null}
            <PrimaryButton disabled={addressCheck !== "valid" || duplicate} onClick={() => setStep("review")}>
              Continue
            </PrimaryButton>
          </div>
        ) : null}

        {(step === "review" || step === "sending") && review ? (
          <div className="flex flex-col gap-24">
            <div className="@container flex flex-col items-center gap-4">
              <p className="type-wide-balance text-text-primary" style={{ fontSize: fittingSize(AmountInput.display(amount), 0) }}>{AmountInput.display(amount)}</p>
              <p className="type-wide-caption text-text-secondary">{SEND_NETWORK}</p>
            </div>
            <dl className="demo-note flex flex-col gap-12 rounded-[16px] px-16 py-16">
              <Row term="Network fee" detail={dollars(review.fee)} />
              <div className="flex items-start justify-between gap-16">
                <dt className="type-wide-label text-text-secondary">To</dt>
                {/* Whole: it is what the person checks, and it cannot be reversed. */}
                <dd className="type-wide-label min-w-0 text-right break-all text-text-primary">{normaliseAddress(address)}</dd>
              </div>
              <Row term="Total" detail={dollars(review.total)} />
            </dl>
            <PrimaryButton
              disabled={step === "sending"}
              busy={step === "sending"}
              onClick={() => setStep("sending")}
            >
              {step === "sending" ? "Sending…" : `Send ${AmountInput.display(amount)}`}
            </PrimaryButton>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function PasteButton({ onPaste }: { readonly onPaste: (text: string) => void }) {
  const [refused, setRefused] = useState(false);
  async function paste() {
    try {
      onPaste(await navigator.clipboard.readText());
      setRefused(false);
    } catch {
      setRefused(true);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={paste} className="demo-glass type-brand-button h-48 rounded-full text-text-primary">
        Paste
      </button>
      {refused ? (
        <p role="status" className="type-wide-caption text-text-secondary">
          This browser did not allow pasting. Paste into the field instead.
        </p>
      ) : null}
    </div>
  );
}

function Row({ term, detail }: { readonly term: string; readonly detail: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className={`type-wide-label text-right text-text-primary max-[240px]:text-left ${wholeFigure(detail)}`}>{detail}</dd>
    </div>
  );
}
