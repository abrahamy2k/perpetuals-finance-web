"use client";

import type { PendingWrite } from "@/core/pending";
import { duplicateCheck, duplicateSendNotice } from "@/core/pending";
import type { KeyboardEvent, ReactNode } from "react";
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
import { Glyph } from "./Glyph";
import { Keypad, keypadKeyFromEvent } from "./Keypad";
import { InlineNote, PrimaryButton, StaleWrites } from "./Sheet";

type Step = "amount" | "address" | "review" | "sending" | SendOutcome;

/** How long the simulated network takes to answer. Nothing leaves the device. */
const SENDING_MS = 1200;


export interface SendSheetProps {
  readonly open: boolean;
  readonly available: Decimal;
  /** The answer the simulated network gives the first time. A retry always goes through. */
  readonly outcome: SendOutcome;
  /** Prices are delayed: the send itself is disabled until they update. */
  readonly stale?: boolean | undefined;
  readonly onClose: () => void;
  readonly onSent: (total: Decimal, address: string) => void;
  /** Told when a send does not go through, so a forced outcome is used once per visit. */
  readonly onNotSent?: (() => void) | undefined;
  /** No answer: the send becomes a pending write in Wallet, holding the amount and the fee. */
  readonly onUnknown?: ((amount: Decimal, fee: Decimal, address: string) => void) | undefined;
  /** Sends still being checked: the same amount to the same address is blocked. */
  readonly pendingWrites?: readonly PendingWrite[] | undefined;
  readonly onViewWallet?: (() => void) | undefined;
}

/** Send USDC: amount, address, review, then one of four outcomes. */
export function SendSheet({ open, available, outcome, onClose, onSent, onNotSent, onUnknown, pendingWrites, onViewWallet, stale }: SendSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="send-title"
      onClose={onClose}
      className="demo-dialog m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-text-primary"
    >
      {open ? (
        <SendFlow
          available={available}
          outcome={outcome}
          onClose={() => dialog.current?.close()}
          onSent={onSent}
          onNotSent={onNotSent}
          onUnknown={onUnknown}
          pendingWrites={pendingWrites}
          onViewWallet={onViewWallet ? () => {
            dialog.current?.close();
            onViewWallet();
          } : undefined}
          stale={stale}
        />
      ) : null}
    </dialog>
  );
}

function SendFlow({ available, outcome, onClose, onSent, onNotSent, onUnknown, pendingWrites = [], onViewWallet, stale = false }: Omit<SendSheetProps, "open">) {
  const [step, setStep] = useState<Step>("amount");
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  const [address, setAddress] = useState("");
  const [fullAddress, setFullAddress] = useState(false);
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

  useEffect(() => {
    if (step !== "sending") return;
    const timer = window.setTimeout(() => {
      if (checkSendAmount(value, latest.current) !== "valid") {
        setStep("amount");
        return;
      }
      const result = attempt === 0 ? outcome : "sent";
      if (result === "sent" && review) onSent(review.total, normaliseAddress(address));
      else onNotSent?.();
      if (result === "unknown" && review) onUnknown?.(review.amount, review.fee, normaliseAddress(address));
      setStep(result);
    }, SENDING_MS);
    return () => window.clearTimeout(timer);
    // The review is fixed while sending; only the step and the attempt start a send.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, attempt]);

  function press(key: AmountKey) {
    setAmount((current) => AmountInput.press(current, key).state);
  }

  function onAmountKey(event: KeyboardEvent<HTMLElement>) {
    const key = keypadKeyFromEvent(event);
    if (!key) return;
    press(key);
    event.preventDefault();
  }

  if (step === "sent" && review) {
    return (
      <Outcome
        icon="/app/icons/ui/check.svg"
        title={`${dollars(review.amount)} sent`}
        display
        primary={{ label: "Done", onClick: onClose }}
      >
        <dl className="mt-24 flex w-full flex-col gap-16">
          <Row term="To" detail={shortAddress(address)} />
          <Row term="Available" detail={dollars(available)} />
          <Row term="Network" detail={SEND_NETWORK} />
          <Row term="Network fee" detail={dollars(review.fee)} />
          <Row term="Total" detail={dollars(review.total)} />
        </dl>
      </Outcome>
    );
  }

  if (step === "notSent" || step === "rejected") {
    return (
      <Outcome
        icon={step === "notSent" ? "/app/icons/ui/wifi-off.svg" : "/app/icons/ui/info-circle.svg"}
        title="Not sent"
        body={step === "notSent" ? "Nothing was charged. Check your connection." : "Nothing was charged. The network did not accept this send."}
        primary={{
          label: "Try again",
          onClick: () => {
            setAttempt((n) => n + 1);
            setStep("sending");
          },
        }}
        secondary={{ label: "Done", onClick: onClose }}
      />
    );
  }

  if (step === "unknown") {
    return (
      <Outcome
        icon="/app/icons/ui/clock.svg"
        title="We could not confirm this send"
        body={
          onUnknown
            ? "It may have gone through. Checking your balance. You can close this. It stays in Wallet as Pending until it clears."
            : "It may have gone through. Checking your balance; this continues in Wallet."
        }
        primary={{ label: onViewWallet ? "View wallet" : "Done", onClick: onViewWallet ?? onClose }}
      />
    );
  }

  const addressCheck = checkSendAddress(address);
  const duplicate =
    addressCheck === "valid" && value !== undefined && duplicateCheck(pendingWrites, { kind: "send", amount: value, address: normaliseAddress(address) }) === "blocked";

  return (
    <div className="flex h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section
        onKeyDown={step === "amount" ? onAmountKey : undefined}
        className="demo-sheet demo-glass-card mx-auto flex w-full max-w-[402px] flex-col gap-24 rounded-t-[38px] px-16 pt-16 pb-24">
        <header className="relative flex h-44 items-center justify-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="demo-glass absolute top-0 left-0 flex size-44 items-center justify-center rounded-full text-icon-primary"
          >
            <Glyph icon="/app/icons/ui/x.svg" size={20} />
          </button>
          <h2 id="send-title" className="type-title-sheet">
            {step === "amount" || step === "address" ? "Send USDC" : "Review send"}
          </h2>
        </header>

        {step === "amount" ? (
          <div className="flex flex-col gap-24">
            <div className="flex flex-col items-center gap-4">
              <output aria-live="polite" aria-label={`Amount ${AmountInput.display(amount)}`} className="type-wide-balance text-text-primary">
                {AmountInput.display(amount)}
              </output>
              <p className="type-wide-caption text-text-secondary">{dollars(available)} available</p>
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                aria-pressed={isMax}
                onClick={() => setAmount((current) => ({ ...current, text: fixed(maximum, 2, false) }))}
                className={`type-wide-caption h-28 rounded-full px-16 ${isMax ? "bg-brand-accent text-bg-canvas" : "demo-glass text-text-primary"}`}
              >
                Max
              </button>
            </div>
            {amountCheck === "aboveAvailable" || isMax ? (
              <InlineNote>
              {amountCheck === "aboveAvailable"
                ? `You can send up to ${dollars(maximum)}. The ${dollars(SEND_NETWORK_FEE)} network fee comes out of your available balance.`
                : `${dollars(SEND_NETWORK_FEE)} network fee comes out of your available balance.`}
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
              {dollars(review.amount)} · {SEND_NETWORK}
            </p>
            <div className="flex flex-col gap-8">
              <label htmlFor="send-address" className="type-wide-caption text-text-secondary">
                To · {SEND_NETWORK} address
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
              <p id="send-address-status" aria-live="polite" className={`type-wide-caption ${addressCheck === "invalid" ? "text-text-loss" : "text-text-secondary"}`}>
                {addressCheck === "invalid"
                  ? "This is not a valid Arbitrum address. Check it and paste it again."
                  : addressCheck === "valid"
                    ? "Valid Arbitrum address"
                    : ""}
              </p>
            </div>
            <PasteButton onPaste={setAddress} label={addressCheck === "empty" ? "Paste" : "Paste a different address"} />
            <p className="type-wide-caption demo-note rounded-[16px] px-16 py-12 text-text-secondary">
              Arbitrum is the network this USDC moves on. Send only to an address that accepts USDC on Arbitrum, or the funds can be lost. Sends cannot
              be reversed.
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
            <div className="flex flex-col items-center gap-4">
              <p className="type-wide-balance text-text-primary">{AmountInput.display(amount)}</p>
              <p className="type-wide-caption text-text-secondary">{SEND_NETWORK}</p>
            </div>
            <dl className="demo-note flex flex-col gap-12 rounded-[16px] px-16 py-16">
              <Row term="Amount" detail={dollars(review.amount)} />
              <Row term="Network fee" detail={dollars(review.fee)} />
              <div className="flex items-start justify-between gap-16">
                <dt className="type-wide-label text-text-secondary">To</dt>
                <dd className="min-w-0">
                  <button
                    type="button"
                    aria-expanded={fullAddress}
                    aria-label={fullAddress ? "Address, showing in full" : `Address ${shortAddress(address)}, show in full`}
                    onClick={() => setFullAddress((shown) => !shown)}
                    className="type-wide-label text-right break-all text-text-primary"
                  >
                    {fullAddress ? normaliseAddress(address) : shortAddress(address)}
                  </button>
                </dd>
              </div>
              <Row term="Network" detail={SEND_NETWORK} />
              <Row term="Total" detail={dollars(review.total)} />
            </dl>
            {fullAddress ? null : <p className="type-wide-caption text-center text-text-secondary">Tap the address to see it in full.</p>}
            {stale && step !== "sending" ? <StaleWrites /> : null}
            <PrimaryButton
              disabled={step === "sending" || stale}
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

function PasteButton({ onPaste, label }: { readonly onPaste: (text: string) => void; readonly label: string }) {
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
        {label}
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
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className="type-wide-label text-right text-text-primary">{detail}</dd>
    </div>
  );
}

function Outcome({
  icon,
  title,
  body,
  primary,
  secondary,
  children,
  display = false,
}: {
  readonly icon: string;
  readonly title: string;
  /** The title is the display figure ("$250.00 sent"). */
  readonly display?: boolean;
  readonly body?: string;
  readonly primary: { readonly label: string; readonly onClick: () => void };
  readonly secondary?: { readonly label: string; readonly onClick: () => void };
  readonly children?: ReactNode;
}) {
  return (
    <section className="demo-outcome mx-auto flex h-full w-full max-w-[402px] flex-col bg-bg-canvas px-16 pb-32">
      <div className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
        <span className="mb-8 flex size-[52px] items-center justify-center rounded-full bg-surface-glass text-brand-accent-soft">
          <Glyph icon={icon} size={24} />
        </span>
        <h2 id="send-title" className={`${display ? "type-wide-balance" : "type-brand-button"} text-text-primary`} tabIndex={-1} autoFocus>
          {title}
        </h2>
        {body ? <p className="type-wide-caption max-w-[300px] text-text-secondary">{body}</p> : null}
        {children}
      </div>
      <div className="flex gap-12">
        {secondary ? (
          <button type="button" onClick={secondary.onClick} className="demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary">
            {secondary.label}
          </button>
        ) : null}
        <button
          type="button"
          onClick={primary.onClick}
          className={`type-brand-button h-[50px] flex-1 rounded-full text-text-primary ${
            secondary ? "bg-fill-primary hover:bg-fill-primary-pressed" : "demo-glass"
          }`}
        >
          {primary.label}
        </button>
      </div>
    </section>
  );
}
