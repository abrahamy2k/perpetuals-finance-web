// Read only probe of Hyperliquid's public info API: one metaAndAssetCtxs request, no key, no writes.
// Prints, for each market of the spec, whether the venue lists it and the fields live mode would use.
// Run: node scripts/probe-hyperliquid.mjs
const ENDPOINT = "https://api.hyperliquid.xyz/info";
// The markets of flows.md §7, in their order (same list as COIN_TICKERS in src/core/coinIcons.ts).
const TICKERS = [
  "BTC", "ETH", "XRP", "SOL", "LTC", "UNI", "ADA", "TRX", "DOGE", "PENGU", "JUP",
  "DOT", "BNB", "LINK", "ARB", "SUSHI", "SUI", "AVAX", "NEAR", "RENDER", "LDO", "TIA",
];

const response = await fetch(ENDPOINT, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  signal: AbortSignal.timeout(10_000),
}).catch((error) => {
  console.error(`Could not reach ${ENDPOINT}: ${error.message}`);
  process.exit(1);
});
if (!response.ok) {
  console.error(`${ENDPOINT} answered ${response.status}`);
  process.exit(1);
}

const [meta, contexts] = await response.json();
const universe = meta.universe.map((asset, index) => ({ ...asset, ctx: contexts[index] }));
const byName = new Map(universe.map((asset) => [asset.name, asset]));
const tables = new Map((meta.marginTables ?? []).map(([id, table]) => [id, table]));

const rows = TICKERS.map((ticker) => {
  const asset = byName.get(ticker);
  const thousand = byName.get(`k${ticker}`);
  if (asset === undefined || asset.isDelisted === true) {
    return {
      ticker,
      listed: false,
      note: [asset?.isDelisted ? "delisted" : "not listed", thousand ? `k${ticker} exists (price per 1000)` : ""]
        .filter(Boolean)
        .join("; "),
    };
  }
  const { ctx } = asset;
  const mark = Number(ctx.markPx);
  const previous = Number(ctx.prevDayPx);
  return {
    ticker,
    listed: true,
    maxLeverage: asset.maxLeverage,
    venueMmr: 1 / (2 * asset.maxLeverage),
    marginTableId: asset.marginTableId ?? null,
    tiers: asset.marginTableId === undefined ? null : JSON.stringify(tables.get(asset.marginTableId)?.marginTiers ?? null),
    markPx: ctx.markPx,
    prevDayPx: ctx.prevDayPx,
    change24hPct: previous > 0 ? ((mark / previous - 1) * 100).toFixed(2) : null,
    fundingRaw: ctx.funding,
    fundingPctPerHourIfHourly: (Number(ctx.funding) * 100).toFixed(4),
    openInterestRaw: ctx.openInterest,
    openInterestUsdIfBaseUnits: (Number(ctx.openInterest) * mark).toFixed(0),
    dayNtlVlm: ctx.dayNtlVlm,
    midPx: ctx.midPx,
    oraclePx: ctx.oraclePx,
  };
});

console.log(`Probe of ${ENDPOINT} at ${new Date().toISOString()}: ${universe.length} perp markets listed by the venue.`);
console.table(rows);
