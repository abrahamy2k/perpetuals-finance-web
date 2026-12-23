import type { Decimal } from "./decimal";
import { ZERO, exact, max } from "./decimal";

/**
 * Send USDC. USDC goes out on Arbitrum, the network the venue uses
 * for USDC deposits and withdrawals. The venue's flat $1.00 network fee is added to the amount,
 * so the most you can send is the available balance less the fee.
 */

export const SEND_NETWORK = "USDC on Arbitrum";
export const SEND_NETWORK_FEE = exact("1.00");
export const SEND_MINIMUM = exact("5.00");

export type SendAmountCheck = "empty" | "belowMinimum" | "aboveAvailable" | "valid";

/** The largest amount that leaves room for the fee: $1,949.14 on $1,950.14 available. */
export function maxSend(available: Decimal): Decimal {
  return max(available.minus(SEND_NETWORK_FEE), ZERO);
}

export function checkSendAmount(amount: Decimal | undefined, available: Decimal): SendAmountCheck {
  if (amount === undefined || amount.isZero()) return "empty";
  if (amount.greaterThan(maxSend(available))) return "aboveAvailable";
  if (amount.lessThan(SEND_MINIMUM)) return "belowMinimum";
  return "valid";
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** Trims what was pasted or typed; spaces and line breaks around an address are common in pastes. */
export function normaliseAddress(text: string): string {
  return text.replace(/\s+/g, "");
}

export type SendAddressCheck = "empty" | "invalid" | "valid";

/** Nobody holds it: what goes there is gone. */
const ZERO_ADDRESS = `0x${"0".repeat(40)}`;

/** A 20 byte hex address with the 0x prefix, and not the zero one. Arbitrum uses Ethereum's address format. */
export function checkSendAddress(text: string): SendAddressCheck {
  const address = normaliseAddress(text);
  if (address === "") return "empty";
  return ADDRESS.test(address) && address.toLowerCase() !== ZERO_ADDRESS ? "valid" : "invalid";
}

/** `0x8f3C…A91e`: the prefix and four characters, an ellipsis, the last four. */
export function shortAddress(address: string): string {
  const value = normaliseAddress(address);
  return value.length <= 10 ? value : `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export interface SendReview {
  readonly amount: Decimal;
  readonly fee: Decimal;
  readonly total: Decimal;
  readonly availableAfter: Decimal;
}

/** Review figures: $250.00 + $1.00 = $251.00, and $1,950.14 available becomes $1,699.14. */
export function sendReview(amount: Decimal, available: Decimal): SendReview {
  const total = amount.plus(SEND_NETWORK_FEE);
  return { amount, fee: SEND_NETWORK_FEE, total, availableAfter: available.minus(total) };
}

/** How a send ends. Only `sent` moves money; `unknown` keeps checking in Wallet. */
export type SendOutcome = "sent" | "notSent" | "rejected" | "unknown";

export const SEND_OUTCOMES: readonly SendOutcome[] = ["sent", "notSent", "rejected", "unknown"];

export function isSendOutcome(value: string | undefined): value is SendOutcome {
  return value !== undefined && (SEND_OUTCOMES as readonly string[]).includes(value);
}
