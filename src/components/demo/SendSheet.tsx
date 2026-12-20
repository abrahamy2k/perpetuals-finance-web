"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import * as AmountInput from "@/core/amountInput";
import type { AmountKey } from "@/core/amountInput";
import type { Decimal } from "@/core/decimal";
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

type Step = "amount" | "address" | "review" | "sending" | SendOutcome;

/** How long the simulated network takes to answer. Nothing leaves the device. */
const SENDING_MS = 1200;

const KEYS: ReadonlyArray<{ readonly key: AmountKey; readonly label: string; readonly letters?: string }> = [
  { key: { type: "digit", digit: 1 }, label: "1", letters: " " },
  { key: { type: "digit", digit: 2 }, label: "2", letters: "ABC" },
  { key: { type: "digit", digit: 3 }, label: "3", letters: "DEF" },
  { key: { type: "digit", digit: 4 }, label: "4", letters: "GHI" },
  { key: { type: "digit", digit: 5 }, label: "5", letters: "JKL" },
  { key: { type: "digit", digit: 6 }, label: "6", letters: "MNO" },
  { key: { type: "digit", digit: 7 }, label: "7", letters: "PQRS" },
  { key: { type: "digit", digit: 8 }, label: "8", letters: "TUV" },
  { key: { type: "digit", digit: 9 }, label: "9", letters: "WXYZ" },
  { key: { type: "decimalSeparator" }, label: "." },
  { key: { type: "digit", digit: 0 }, label: "0" },
  { key: { type: "delete" }, label: "Delete" },
];

export interface SendSheetProps {
  readonly open: boolean;
  readonly available: Decimal;
  /** The answer the simulated network gives the first time. A retry always goes through. */
  readonly outcome: SendOutcome;
  readonly onClose: () => void;
  readonly onSent: (total: Decimal) => void;
}

/** Send USDC, flow I: amount, address, review, then one of four outcomes (Figma, Screens / Trade). */
export function SendSheet({ open, available, outcome, onClose, onSent }: SendSheetProps) {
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
      {open ? <SendFlow available={available} outcome={outcome} onClose={() => dialog.current?.close()} onSent={onSent} /> : null}
    </dialog>
  );
}

function SendFlow({ available, outcome, onClose, onSent }: Omit<SendSheetProps, "open">) {
  const [step, setStep] = useState<Step>("amount");
  const [amount, setAmount] = useState(() => AmountInput.amountInput());
  const [address, setAddress] = useState("");
  const [fullAddress, setFullAddress] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [startBalance] = useState(available);

  const value = AmountInput.value(amount);
  const amountCheck = checkSendAmount(value, startBalance);
  const maximum = maxSend(startBalance);
  const isMax = value !== undefined && value.equals(maximum);
  const review = value === undefined ? undefined : sendReview(value, startBalance);

  useEffect(() => {
    if (step !== "sending") return;
    const timer = window.setTimeout(() => {
      const result = attempt === 0 ? outcome : "sent";
      if (result === "sent" && review) onSent(review.total);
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
    if (event.target instanceof HTMLButtonElement && (event.key === "Enter" || event.key === " ")) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^[0-9]$/.test(event.key)) press({ type: "digit", digit: Number(event.key) });
    else if (event.key === "." || event.key === ",") press({ type: "decimalSeparator" });
    else if (event.key === "Backspace") press({ type: "delete" });
    else return;
    event.preventDefault();
  }

  if (step === "sent" && review) {
    return (
      <Outcome
        icon="/app/icons/ui/check.svg"
        title={`${dollars(review.amount)} sent`}
        primary={{ label: "Done", onClick: onClose }}
      >
        <p className="type-wide-label text-text-secondary">Available</p>
        <p className="type-wide-balance text-text-primary">{dollars(review.availableAfter)}</p>
        <dl className="mt-24 flex w-full flex-col gap-16">
          <Row term="To" detail={shortAddress(address)} />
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
        body="It may have gone through. Checking your balance; this continues in Wallet."
        primary={{ label: "Done", onClick: onClose }}
      />
    );
  }

  const addressCheck = checkSendAddress(address);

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
              <p className="type-wide-caption text-text-secondary">{dollars(startBalance)} available</p>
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
            <Note show={amountCheck === "aboveAvailable" || isMax}>
              {amountCheck === "aboveAvailable"
                ? `You can send up to ${dollars(maximum)}. The ${dollars(SEND_NETWORK_FEE)} network fee comes out of your available balance.`
                : `${dollars(SEND_NETWORK_FEE)} network fee comes out of your available balance.`}
            </Note>
            <Note show={amountCheck === "belowMinimum"}>{`The smallest send is ${dollars(SEND_MINIMUM)}.`}</Note>
            <Primary disabled={amountCheck !== "valid"} onClick={() => setStep("address")}>
              Continue
            </Primary>
            <div role="group" aria-label="Keypad" className="grid grid-cols-3 gap-8">
              {KEYS.map(({ key, label, letters }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => press(key)}
                  aria-label={key.type === "delete" ? "Delete" : key.type === "decimalSeparator" ? "Decimal point" : undefined}
                  className={`flex h-[50px] flex-col items-center justify-center rounded-[10px] text-text-primary ${
                    key.type === "digit" ? "demo-key" : ""
                  }`}
                >
                  {key.type === "delete" ? (
                    <Glyph icon="/app/icons/ui/backspace.svg" size={22} />
                  ) : (
                    <>
                      <span className="text-[24px] leading-[28px]">{label}</span>
                      {letters ? <span className="text-[9px] leading-[10px] font-semibold tracking-[0.12em]" aria-hidden="true">{letters}</span> : null}
                    </>
                  )}
                </button>
              ))}
            </div>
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
              Sends cannot be reversed. Check the address and that it accepts {SEND_NETWORK}.
            </p>
            <Primary disabled={addressCheck !== "valid"} onClick={() => setStep("review")}>
              Continue
            </Primary>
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
            <p className="type-wide-caption text-center text-text-secondary">Sends cannot be reversed. Tap the address to see it in full.</p>
            <Primary
              disabled={step === "sending"}
              busy={step === "sending"}
              onClick={() => setStep("sending")}
            >
              {step === "sending" ? "Sending…" : `Send ${AmountInput.display(amount)}`}
            </Primary>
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

function Note({ show, children }: { readonly show: boolean; readonly children: string }) {
  if (!show) return null;
  return (
    <p role="status" className="demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-text-secondary">
      <Glyph icon="/app/icons/ui/info-circle.svg" size={16} className="mt-2 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function Primary({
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
      className="type-brand-button h-[50px] rounded-full bg-fill-primary text-text-primary transition-colors duration-150 ease-out hover:bg-fill-primary-pressed disabled:bg-surface-glass disabled:text-text-muted"
    >
      {children}
    </button>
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
}: {
  readonly icon: string;
  readonly title: string;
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
        <h2 id="send-title" className="type-brand-button text-text-primary" tabIndex={-1} autoFocus>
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
