"use client";

import { useState } from "react";
import type { Decimal } from "@/core/decimal";
import { leverage, price, signedPercent } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import { TOP_MOVERS, topMovers as coreTopMovers } from "@/core/topMovers";
import { CoinMark } from "./CoinMark";
import { Glyph } from "./Glyph";
import { SheetDialog, SheetHeader } from "./Sheet";


function Change({ value }: { readonly value: Decimal | undefined }) {
  if (value === undefined) return null;
  const tone = value.isZero() ? "text-text-secondary" : value.isPositive() ? "text-text-gain" : "text-text-loss";
  return <span className={`type-wide-change ${tone}`}>{signedPercent(value)}</span>;
}

/** Markets that moved most in 24 hours, either way, leaving out the recent ones (core rule, in listing order). */
export function topMovers(markets: readonly LiveMarket[], exclude: readonly string[], count = TOP_MOVERS): LiveMarket[] {
  const listed = markets.toSorted((a, b) => a.order - b.order);
  return coreTopMovers(listed, exclude, (m) => m.symbol, (m) => m.change24h, count);
}

/** Markets put in order by an earlier reading, with the figures they have now. */
export function asNow(ordered: readonly LiveMarket[], markets: ReadonlyMap<string, LiveMarket>): LiveMarket[] {
  return ordered.map((market) => markets.get(market.symbol) ?? market);
}

/** Search by ticker or name, case and spaces ignored: "sol", "Solana" and "SOL-USD" all find SOL. */
export function searchMarkets(markets: readonly LiveMarket[], query: string): LiveMarket[] {
  const needle = query.trim().toLowerCase().replace(/\s+/g, "");
  if (needle === "") return [];
  return markets.filter((m) => [m.symbol, m.baseAsset, m.name].some((text) => text.toLowerCase().replace(/\s+/g, "").includes(needle)));
}

export interface MarketPickerProps {
  readonly open: boolean;
  readonly markets: ReadonlyMap<string, LiveMarket>;
  /** The markets as ordered by their moves, when that is refreshed less often than the prices. */
  readonly ranking?: ReadonlyMap<string, LiveMarket> | undefined;
  readonly recent: readonly string[];
  readonly onPick: (symbol: string) => void;
  readonly onClose: () => void;
}

/** New trade: recent markets, then top movers, with search. */
export function MarketPicker({ open, markets, ranking, recent, onPick, onClose }: MarketPickerProps) {
  return (
    <SheetDialog open={open} labelledBy="picker-title" onClose={onClose}>
      <PickerBody markets={markets} ranking={ranking} recent={recent} onPick={onPick} onClose={onClose} />
    </SheetDialog>
  );
}

function PickerBody({ markets, ranking, recent, onPick, onClose }: Omit<MarketPickerProps, "open">) {
  const [query, setQuery] = useState("");
  const list = [...markets.values()];
  const results = searchMarkets(list, query);
  const searching = query.trim() !== "";

  return (
    <div className="flex min-h-full flex-col justify-end" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="demo-sheet demo-glass-card mx-auto flex max-h-[min(calc(100dvh-56px),818px)] w-full max-w-[402px] flex-col gap-16 overflow-hidden rounded-t-[38px] px-16 pt-16">
        <SheetHeader id="picker-title" title="New trade" onClose={onClose} />
        <label className="demo-field-input flex h-44 shrink-0 items-center gap-8 rounded-full px-16 focus-within:outline-2 focus-within:outline-brand-accent">
          <Glyph icon="/app/icons/ui/search.svg" size={18} className="text-text-secondary" />
          <span className="sr-only">Search markets</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            autoComplete="off"
            spellCheck={false}
            className="type-body-large h-full min-w-0 flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-secondary"
          />
        </label>
        <div className="-mx-16 min-h-0 overflow-y-auto px-16 pt-8 pb-24">
          {searching ? (
            results.length > 0 ? (
              <MarketList title="Results" id="picker-results" markets={results} onPick={onPick} />
            ) : (
              <p role="status" className="type-body-default py-24 text-center text-text-secondary">
                No markets match “{query.trim()}”.
              </p>
            )
          ) : (
            <RecentAndMovers markets={markets} ranking={ranking} recent={recent} onPick={onPick} heading="h3" />
          )}
        </div>
      </section>
    </div>
  );
}

/** Before anything is typed, in the picker and in Search: the recent markets, then the ones that moved most. */
export function RecentAndMovers({
  markets,
  ranking = markets,
  recent,
  onPick,
  heading,
}: {
  readonly markets: ReadonlyMap<string, LiveMarket>;
  readonly ranking?: ReadonlyMap<string, LiveMarket> | undefined;
  readonly recent: readonly string[];
  readonly onPick: (symbol: string) => void;
  readonly heading: "h2" | "h3";
}) {
  const recentMarkets = recent.flatMap((symbol) => markets.get(symbol) ?? []);
  const movers = asNow(topMovers([...ranking.values()], recent), markets);
  return (
    <div className="flex flex-col gap-32">
      {recentMarkets.length > 0 ? <MarketList title="Recent" id="recent-markets" markets={recentMarkets} onPick={onPick} heading={heading} /> : null}
      {movers.length > 0 ? <MarketList title="Top movers" id="top-movers" markets={movers} onPick={onPick} heading={heading} /> : null}
    </div>
  );
}

function MarketList({
  title,
  id,
  markets,
  onPick,
  heading: Heading = "h3",
}: {
  readonly title: string;
  readonly id: string;
  readonly markets: readonly LiveMarket[];
  readonly onPick: (symbol: string) => void;
  readonly heading?: "h2" | "h3";
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-8">
      <Heading id={id} className="type-wide-section text-text-primary">
        {title}
      </Heading>
      <ul className="flex flex-col">
        {markets.map((market) => (
          <li key={market.symbol}>
            <button
              type="button"
              onClick={() => onPick(market.symbol)}
              className="flex min-h-[58px] w-full items-center justify-between max-[230px]:flex-wrap rounded-[12px] text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
            >
              <span className="flex items-center gap-12">
                <CoinMark mark={market.mark} size={36} />
                <span className="flex flex-col">
                  <span className="flex items-end gap-4">
                    <span className="type-wide-ticker text-text-primary">{market.baseAsset}</span>
                    <span className="type-label-tag pb-4 text-text-primary">{leverage(market.maxLeverage)}</span>
                  </span>
                  <span className="type-wide-caption text-text-secondary">{market.name}</span>
                </span>
              </span>
              <span className="flex flex-col items-end gap-4">
                <span className="type-wide-price text-text-primary">{price(market.price)}</span>
                <Change value={market.change24h} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
