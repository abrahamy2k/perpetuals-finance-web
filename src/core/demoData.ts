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

/** Demo assumptions (flows.md §7): 0.5 percent maintenance margin, 0.05 percent fee at each fill, $10 minimum margin. */
export const DEMO_RULES: TradingRules = {
  maintenanceMarginRate: exact("0.005"),
  feeRate: exact("0.0005"),
  minimumMargin: whole(10),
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

/**
 * Every market of the flows.md §7 demo dataset, in its order: the ten above plus the Home rewards,
 * banner and Top gainers and losers markets. The scripted demo session walks all of them.
 * The walk draws by position, so a market added or swapped here keeps the order of the others. Maximum
 * leverage is a demo figure for each market, not a venue's limit.
 */
export const SPEC_DEMO_MARKETS: readonly Market[] = [
  ...DEMO_MARKETS,
  market("JUP", "Jupiter", "0.5120", "0.0012", 10),
  market("DOT", "Polkadot", "3.72", "-0.0115", 25),
  market("BNB", "BNB", "812.52", "-0.0103", 40),
  market("LINK", "Chainlink", "18.42", "0.0180", 10),
  market("ARB", "Arbitrum", "0.4800", "0.0218", 80),
  market("SUSHI", "Sushi", "0.8500", "0.0144", 25),
  market("SUI", "Sui", "3.86", "0.1745", 10),
  market("AVAX", "Avalanche", "24.36", "0.1420", 10),
  market("NEAR", "NEAR Protocol", "2.71", "0.1199", 10),
  market("RENDER", "Render", "3.48", "-0.1567", 10),
  market("LDO", "Lido DAO", "1.12", "-0.1491", 5),
  market("TIA", "Celestia", "1.62", "-0.1317", 10),
];

const MARKETS_BY_SYMBOL = new Map(SPEC_DEMO_MARKETS.map((item) => [item.symbol, item]));

export function demoMarket(symbol: string): Market | undefined {
  return MARKETS_BY_SYMBOL.get(symbol);
}

export const DEMO_SOL_STATS: MarketStats = {
  volume24h: exact("5930000000"),
  high24h: exact("189.98"),
  openInterest: exact("1070000000"),
  fundingRatePerHour: exact("0.000041"),
};

/** ETH-USD funding per hour: negative, so shorts pay (flows.md §0). */
export const DEMO_ETH_FUNDING_RATE_PER_HOUR = exact("-0.000041");

export const DEMO_POSITIONS: readonly Position[] = [
  {
    id: "demo-sol-long",
    marketSymbol: "SOL-USD",
    direction: "long",
    leverage: 5,
    margin: whole(70),
    size: whole(350),
    entryPrice: exact("182.40"),
    autoClose: { takeProfit: exact("200.64"), stopLoss: exact("173.28") },
  },
  {
    id: "demo-eth-short",
    marketSymbol: "ETH-USD",
    direction: "short",
    leverage: 10,
    margin: whole(150),
    size: whole(1500),
    entryPrice: exact("3842.50"),
    autoClose: {},
  },
  {
    id: "demo-doge-long",
    marketSymbol: "DOGE-USD",
    direction: "long",
    leverage: 10,
    margin: whole(200),
    size: whole(2000),
    entryPrice: exact("0.2340"),
    autoClose: {},
  },
];

/**
 * Brand book frame 05 pair (flows.md §7): risk and outcome side by side, a losing
 * position that is Safe and a winning one in Danger. Not part of the demo account.
 */
export const DEMO_FRAME_PAIR: readonly Position[] = [
  {
    id: "frame-ada-long",
    marketSymbol: "ADA-USD",
    direction: "long",
    leverage: 3,
    margin: whole(100),
    size: whole(300),
    entryPrice: exact("0.8400"),
    autoClose: {},
  },
  {
    id: "frame-btc-long",
    marketSymbol: "BTC-USD",
    direction: "long",
    leverage: 80,
    margin: whole(50),
    size: whole(4000),
    entryPrice: exact("117000"),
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
