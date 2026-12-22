"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import type { Decimal } from "@/core/decimal";
import { leverage, price, signedPercent } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { Glyph } from "./Glyph";
import { RecentAndMovers, asNow, searchMarkets } from "./MarketPicker";
import { ScreenTitle, TitleBand } from "./ScreenTitle";
import { FeedErrorNote, StaleNote } from "./StaleNote";

type Filter = "gainers" | "losers" | "highest";

/**
 * The leverage chip. The fixed table has several markets at 80X. On the venue's limits the highest maximum
 * belongs to one market, so the chip gathers the few that allow 20X or more.
 */
export function leverageFilter(markets: readonly LiveMarket[]): { readonly label: string; readonly from: number } {
  return markets.filter((m) => m.maxLeverage >= 80).length > 1 ? { label: "80X", from: 80 } : { label: "20X+", from: 20 };
}

/** The list after search and filters. Gainers and Losers sort by the move; the leverage chip keeps the markets that allow it. */
export function filterMarkets(markets: readonly LiveMarket[], query: string, filters: ReadonlySet<Filter>): LiveMarket[] {
  let list = query.trim() === "" ? [...markets] : searchMarkets(markets, query);
  if (filters.has("highest")) {
    const { from } = leverageFilter(markets);
    list = list.filter((m) => m.maxLeverage >= from);
  }
  const up = filters.has("gainers");
  const down = filters.has("losers");
  if (up !== down) {
    list = list
      .filter((m) => m.change24h !== undefined && (up ? m.change24h.greaterThan(0) : m.change24h.lessThan(0)))
      .toSorted((a, b) => (up ? 1 : -1) * (b.change24h?.comparedTo(a.change24h ?? 0) ?? 0));
  }
  return list;
}

function Change({ value }: { readonly value: Decimal | undefined }) {
  if (value === undefined) return null;
  const tone = value.isZero() ? "text-text-secondary" : value.isPositive() ? "text-text-gain" : "text-text-loss";
  return <span className={`type-wide-change ${tone}`}>{signedPercent(value)}</span>;
}

export interface MarketsScreenProps {
  readonly markets: ReadonlyMap<string, LiveMarket>;
  /** What the list is ordered by, when that is refreshed less often than the prices: rows then do not jump. */
  readonly ranking?: ReadonlyMap<string, LiveMarket> | undefined;
  /** First line under the title: the example prices note. */
  readonly note?: ReactNode;
  /** The markets last traded, newest first: what Search shows, with the top movers, before anything is typed. */
  readonly recent: readonly string[];
  readonly onOpenMarket: (symbol: string) => void;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
  readonly feedError: boolean;
  readonly stale: boolean;
  readonly onRetry: () => void;
  readonly now: number;
}

/** Markets: search, Gainers, Losers and leverage filters, every market. */
export function MarketsScreen({ markets, ranking = markets, note, recent, onOpenMarket, onTab, onNewTrade, feedError, stale, onRetry, now }: MarketsScreenProps) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ReadonlySet<Filter>>(new Set());
  // Search: focusing the field gives the screen to Recent and Top movers, then to the results, with Cancel.
  const [searching, setSearching] = useState(false);
  const ordered = [...ranking.values()];
  const list = asNow(filterMarkets(ordered, query, filters), markets);
  const chips: ReadonlyArray<{ readonly key: Filter; readonly label: string }> = [
    { key: "gainers", label: "Gainers" },
    { key: "losers", label: "Losers" },
    { key: "highest", label: leverageFilter(ordered).label },
  ];
  const active = chips.filter((f) => filters.has(f.key)).map((f) => f.label);

  function toggle(key: Filter) {
    setFilters((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else {
        next.add(key);
        if (key === "gainers") next.delete("losers");
        if (key === "losers") next.delete("gainers");
      }
      return next;
    });
  }

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px]" />
      <TitleBand title="Markets" quiet={searching} />
      <main id="main" className="flex flex-1 flex-col gap-16 px-16 pt-[68px] pb-[136px]">
        <ScreenTitle quiet={searching}>Markets</ScreenTitle>
        {note}
        {feedError ? (
          <FeedErrorNote onRetry={onRetry} />
        ) : stale ? (
          <StaleNote now={now} />
        ) : null}
        <div className="flex items-center gap-12">
          <label className="demo-field-input flex h-44 min-w-0 flex-1 items-center gap-8 rounded-full px-16 focus-within:outline-2 focus-within:outline-brand-accent">
            <Glyph icon="/app/icons/ui/search.svg" size={18} className="text-text-secondary" />
            <span className="sr-only">Search markets</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setSearching(true)}
              placeholder="Search"
              autoComplete="off"
              spellCheck={false}
              className="type-body-default h-full min-w-0 flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-secondary"
            />
          </label>
          {searching ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSearching(false);
              }}
              className="type-brand-link min-h-44 shrink-0 text-brand-accent-soft"
            >
              Cancel
            </button>
          ) : null}
        </div>
        {searching ? (
          query.trim() !== "" && list.length > 0 ? (
            <p className="flex items-baseline justify-between">
              <span className="type-wide-section text-text-primary">Results</span>
              <span className="type-wide-caption text-text-secondary" aria-live="polite">
                {list.length} {list.length === 1 ? "market" : "markets"}
              </span>
            </p>
          ) : null
        ) : (
          <div role="group" aria-label="Filters" className="flex gap-8">
            {chips.map((filter) => {
              const on = filters.has(filter.key);
              return (
                <button
                  key={filter.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(filter.key)}
                  className={`type-label-chip h-36 rounded-full px-16 ${on ? "bg-text-primary text-bg-canvas" : "demo-chip text-text-primary"}`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        )}
        {searching && query.trim() === "" ? (
          <RecentAndMovers markets={markets} ranking={ranking} recent={recent} onPick={onOpenMarket} heading="h2" />
        ) : list.length === 0 ? (
          <div role="status" className="flex flex-col items-center gap-12 py-32 text-center">
            <p className="type-body-default text-text-secondary">
              {query.trim() !== ""
                ? `No markets match “${query.trim()}”${active.length ? ` and ${active.join(" and ")}` : ""}.`
                : `No markets match ${active.join(" and ")}.`}
            </p>
            <button
              type="button"
              onClick={() => {
                setFilters(new Set());
                setQuery("");
              }}
              className="type-brand-link min-h-44 px-8 text-brand-accent-soft"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <ul className="flex flex-col">
            {list.map((market) => (
              <li key={market.symbol}>
                <button
                  type="button"
                  onClick={() => onOpenMarket(market.symbol)}
                  className="flex min-h-[66px] w-full items-center justify-between rounded-[12px] px-12 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
                >
                  <span className="flex items-center gap-12">
                    <CoinMark mark={market.mark} size={32} />
                    <span className="flex flex-col">
                      <span className="flex items-end gap-4">
                        <span className="type-wide-ticker text-text-primary">
                          <Highlight text={market.baseAsset} query={searching ? query : ""} />
                        </span>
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
        )}
      </main>
      <Dock selected="markets" onTab={onTab} onNewTrade={onNewTrade} />
    </div>
  );
}

/** The part of a ticker that matches what was typed, in the accent (Figma Search / Typing). */
function Highlight({ text, query }: { readonly text: string; readonly query: string }) {
  const needle = query.trim().toLowerCase();
  const at = needle === "" ? -1 : text.toLowerCase().indexOf(needle);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="text-brand-accent-soft">{text.slice(at, at + needle.length)}</span>
      {text.slice(at + needle.length)}
    </>
  );
}
