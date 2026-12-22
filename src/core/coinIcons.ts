/**
 * Coin icons for the markets in flows.md §7, served from `public/coins/`.
 *
 * Every file is a verbatim copy from `@web3icons/core` 4.0.62 (MIT); the licence and the
 * origin of each file are in `public/coins/LICENSE` and `public/coins/SOURCES.md`, copied
 * from the shared folder by `npm run icons:sync`. A ticker with no openly licensed icon maps
 * to `null`: it is never drawn or replaced by a made up mark. Its market shows a neutral
 * monogram token instead (`coinMark`), its initial in the system's neutral circle.
 */

export const COIN_TICKERS = [
  "BTC", "ETH", "XRP", "SOL", "LTC", "UNI", "ADA", "TRX", "DOGE", "PENGU", "JUP",
  "DOT", "BNB", "LINK", "ARB", "SUSHI", "SUI", "AVAX", "NEAR", "RENDER", "LDO", "TIA",
] as const;

export type CoinTicker = (typeof COIN_TICKERS)[number];

export interface CoinIcon {
  /** Path the demo serves the SVG from, for example `/coins/btc.svg`. */
  readonly src: string;
  readonly licence: "MIT";
  readonly source: "@web3icons/core@4.0.62";
}

/** Tickers no acceptable set covers. Listed, never drawn. */
const MISSING: ReadonlySet<CoinTicker> = new Set<CoinTicker>(["PENGU"]);

/** Tickers whose file in the package carries an older name. */
const FILE_NAME: Partial<Record<CoinTicker, string>> = { RENDER: "rndr" };

function icon(ticker: CoinTicker): CoinIcon | null {
  if (MISSING.has(ticker)) return null;
  return { src: `/coins/${FILE_NAME[ticker] ?? ticker.toLowerCase()}.svg`, licence: "MIT", source: "@web3icons/core@4.0.62" };
}

export const COIN_ICONS: Readonly<Record<CoinTicker, CoinIcon | null>> = Object.fromEntries(
  COIN_TICKERS.map((ticker) => [ticker, icon(ticker)]),
) as Record<CoinTicker, CoinIcon | null>;

export function isCoinTicker(value: string): value is CoinTicker {
  return (COIN_TICKERS as readonly string[]).includes(value);
}

/** Assets that are not markets but are drawn: USDC, the only collateral (Wallet and Add funds rows). */
const ASSET_ICONS: Readonly<Record<string, CoinIcon>> = {
  USDC: { src: "/coins/usdc.svg", licence: "MIT", source: "@web3icons/core@4.0.62" },
};

/** The icon for a market's base asset or for USDC, or `undefined` when it has none. */
export function coinIcon(baseAsset: string): CoinIcon | undefined {
  if (isCoinTicker(baseAsset)) return COIN_ICONS[baseAsset] ?? undefined;
  return ASSET_ICONS[baseAsset];
}

/** What a market row draws: the licensed icon, or a neutral monogram with the ticker's initial. */
export type CoinMark =
  | { readonly kind: "icon"; readonly icon: CoinIcon }
  | { readonly kind: "monogram"; readonly letter: string };

export function coinMark(baseAsset: string): CoinMark {
  const found = coinIcon(baseAsset);
  if (found !== undefined) return { kind: "icon", icon: found };
  return { kind: "monogram", letter: baseAsset.slice(0, 1).toUpperCase() };
}
