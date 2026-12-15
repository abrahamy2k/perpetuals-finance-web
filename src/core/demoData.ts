import { exact, whole } from "./decimal";
import { snapshot, accountSummary } from "./position";
import type { PositionSnapshot, AccountSummary } from "./position";
import type { Market, MarketStats, Position, TradingRules } from "./types";

/**
 * Demo data. None of these prices, balances or results are real.
 * Every figure agrees with the formulas under `DEMO_RULES`; the shared test
 * vectors check each one. The interface labels this data as demo data.
 */
export const DEMO_LABEL = "Demo data";

/** Demo assumptions: 0.5 percent maintenance margin, 0.05 percent taker fee, 10 dollar minimum. */
export const DEMO_RULES: TradingRules = {
  maintenanceMarginRate: exact("0.005"),
  takerFeeRate: exact("0.0005"),
  minimumPositionSize: whole(10),
};

export const DEMO_AVAILABLE = exact("1950.14");

function market(baseAsset: string, name: string, price: string, change: string, maxLeverage: number): Market {
  return { symbol: `${baseAsset}-USD`, baseAsset, name, price: exact(price), change24h: exact(change), maxLeverage };
}

export const DEMO_MARKETS: readonly Market[] = [
  market("BTC", "Bitcoin", "118142.72", "0.0112", 80),
  market("ETH", "Ethereum", "3790.12", "0.0090", 45),
  market("XRP", "XRP", "3.52", "0.0080", 40),
  market("SOL", "Solana", "187.01", "-0.0075", 25),
  market("LTC", "Litecoin", "108.52", "0.0080", 40),
  market("UNI", "Uniswap", "10.19", "0.0087", 40),
  market("ADA", "Cardano", "0.8204", "0.0030", 20),
  market("TRX", "Tron", "0.3412", "-0.0011", 20),
  market("DOGE", "Dogecoin", "0.2214", "-0.0031", 10),
  market("PENGU", "Pudgy Penguins", "0.036704", "0.0218", 5),
];

const MARKETS_BY_SYMBOL = new Map(DEMO_MARKETS.map((item) => [item.symbol, item]));

export function demoMarket(symbol: string): Market | undefined {
  return MARKETS_BY_SYMBOL.get(symbol);
}

export const DEMO_SOL_STATS: MarketStats = {
  volume24h: exact("5930000000"),
  high24h: exact("189.98"),
  openInterest: exact("1070000000"),
  fundingRatePerHour: exact("0.000041"),
};

export const DEMO_POSITIONS: readonly Position[] = [
  {
    id: "demo-sol-long",
    marketSymbol: "SOL-USD",
    direction: "long",
    leverage: 5,
    margin: whole(70),
    entryPrice: exact("182.40"),
    autoClose: { takeProfit: exact("200.64"), stopLoss: exact("173.28") },
  },
  {
    id: "demo-eth-short",
    marketSymbol: "ETH-USD",
    direction: "short",
    leverage: 10,
    margin: whole(150),
    entryPrice: exact("3842.50"),
    autoClose: {},
  },
  {
    id: "demo-doge-long",
    marketSymbol: "DOGE-USD",
    direction: "long",
    leverage: 10,
    margin: whole(200),
    entryPrice: exact("0.2340"),
    autoClose: {},
  },
];

/** Open positions valued at the demo market prices. */
export function demoSnapshots(): PositionSnapshot[] {
  return DEMO_POSITIONS.flatMap((position) => {
    const item = demoMarket(position.marketSymbol);
    return item ? [snapshot(position, item.price, DEMO_RULES)] : [];
  });
}

export function demoAccountSummary(): AccountSummary {
  return accountSummary(DEMO_AVAILABLE, demoSnapshots());
}
