import type { TradingRules } from "./types";

/**
 * Rules by market. On the venue's limits every market has its own maintenance tiers, so whatever values
 * an account asks for the rules of the market it is valuing, never for one set of rules.
 */
export type RulesFor = (marketSymbol: string) => TradingRules;

/** One set of rules for every market (the fixed demo table), or the rules of each. */
export type RulesSource = TradingRules | RulesFor;

export function rulesOf(source: RulesSource, marketSymbol: string): TradingRules {
  return typeof source === "function" ? source(marketSymbol) : source;
}
