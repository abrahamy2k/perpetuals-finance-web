import type { DemoAccount } from "./account";
import type { Decimal } from "./decimal";
import { exact } from "./decimal";

/**
 * Rewards (flows.md §7): each card pays once per account, on the first position opened in its market while
 * the card is unpaid, long or short. The account pays it inside its own open and fill path
 * (src/core/account.ts), as a step after the open and its fee, so no screen can pay one or miss one.
 * Closing, losing or liquidation never takes it back. Held to the `rewards` cases in the shared vectors.
 */
export interface Reward {
  readonly marketSymbol: string;
  readonly amount: Decimal;
}

/** A reward the account received, and the position whose open earned it. */
export interface RewardPayment extends Reward {
  readonly positionId: string;
}

/** The cards on Home, in their order. */
export const REWARDS: readonly Reward[] = [
  { marketSymbol: "XRP-USD", amount: exact("5") },
  { marketSymbol: "JUP-USD", amount: exact("10") },
  { marketSymbol: "ETH-USD", amount: exact("15") },
  { marketSymbol: "DOT-USD", amount: exact("10") },
];

/** Credits the market's reward for a position that just opened, if its card is still unpaid. */
export function payReward(account: DemoAccount, marketSymbol: string, positionId: string): DemoAccount {
  const reward = REWARDS.find((r) => r.marketSymbol === marketSymbol);
  const payments = account.rewards ?? [];
  if (!reward || payments.some((p) => p.marketSymbol === marketSymbol)) return account;
  return { ...account, available: account.available.plus(reward.amount), rewards: [...payments, { ...reward, positionId }] };
}

/** The reward this position's open earned, if it earned one. */
export function rewardFor(account: Pick<DemoAccount, "rewards">, positionId: string): RewardPayment | undefined {
  return account.rewards?.find((p) => p.positionId === positionId);
}

export interface RewardCard {
  readonly marketSymbol: string;
  /** "+5 USDC", the same paid or not. */
  readonly amount: string;
  /** "Trade XRP", then "Paid". */
  readonly label: string;
  /** "Trade XRP", paid or not: the card keeps the width this label gives it. */
  readonly condition: string;
  readonly paid: boolean;
}

/** What each card on Home reads for this account. A paid card stays, with its amount. */
export function rewardCards(account: Pick<DemoAccount, "rewards">): RewardCard[] {
  return REWARDS.map(({ marketSymbol, amount }) => {
    const paid = account.rewards?.some((p) => p.marketSymbol === marketSymbol) ?? false;
    const condition = `Trade ${marketSymbol.replace(/-USD$/, "")}`;
    return { marketSymbol, amount: `+${amount.toFixed(0)} USDC`, label: paid ? "Paid" : condition, condition, paid };
  });
}
