"use client";

import { useState } from "react";
import type { Decimal } from "@/core/decimal";
import { leverage, price, signedPercent } from "@/core/format";
import type { LiveMarket } from "@/core/live";
import { CoinMark } from "./CoinMark";
import type { Tab } from "./Dock";
import { Dock } from "./Dock";
import { Glyph } from "./Glyph";
import { searchMarkets } from "./MarketPicker";

type Filter = "gainers" | "losers" | "max80";

const FILTERS: ReadonlyArray<{ readonly key: Filter; readonly label: string }> = [
  { key: "gainers", label: "Gainers" },
  { key: "losers", label: "Losers" },
  { key: "max80", label: "80X" },
];

/** The list after search and filters. Gainers and Losers sort by the move; 80X keeps the markets that allow it. */
export function filterMarkets(markets: readonly LiveMarket[], query: string, filters: ReadonlySet<Filter>): LiveMarket[] {
  let list = query.trim() === "" ? [...markets] : searchMarkets(markets, query);
  if (filters.has("max80")) list = list.filter((m) => m.maxLeverage >= 80);
  const up = filters.has("gainers");
  const down = filters.has("losers");
  if (up !== down) {
    list = list
      .filter((m) => m.change24h !== undefined && (up ? m.change24h.greaterThan(0) : m.change24h.lessThan(0)))
      .toSorted((a, b) => (up ? 1 : -1) * ((b.change24h?.comparedTo(a.change24h ?? 0) ?? 0)));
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
  readonly onOpenMarket: (symbol: string) => void;
  readonly onTab: (tab: Tab) => void;
  readonly onNewTrade: () => void;
}

/** M1 Markets (Figma 1485:1775): search, Gainers, Losers and 80X filters, every market. */
export function MarketsScreen({ markets, onOpenMarket, onTab, onNewTrade }: MarketsScreenProps) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ReadonlySet<Filter>>(new Set());
  const list = filterMarkets([...markets.values()], query, filters);
  const active = FILTERS.filter((f) => filters.has(f.key)).map((f) => f.label);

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
      <main id="main" className="flex flex-1 flex-col gap-16 px-16 pt-[72px] pb-[136px]">
        <h1 className="type-title-sheet text-center text-text-primary">Markets</h1>
        <label className="demo-field-input mt-16 flex h-44 items-center gap-8 rounded-full px-16 focus-within:outline-2 focus-within:outline-brand-accent">
          <Glyph icon="/app/icons/ui/search.svg" size={18} className="text-text-secondary" />
          <span className="sr-only">Search markets</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            autoComplete="off"
            spellCheck={false}
            className="type-body-default h-full min-w-0 flex-1 bg-transparent text-text-primary outline-none placeholder:text-text-secondary"
          />
        </label>
        <div role="group" aria-label="Filters" className="flex gap-8">
          {FILTERS.map((filter) => {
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
        {list.length === 0 ? (
          <div role="status" className="flex flex-col items-center gap-12 py-32 text-center">
            <p className="type-body-default text-text-secondary">
              {query.trim() !== "" ? `No markets match “${query.trim()}”${active.length ? ` and ${active.join(" and ")}` : ""}.` : `No markets match ${active.join(" and ")}.`}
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
        )}
      </main>
      <Dock selected="markets" onTab={onTab} onNewTrade={onNewTrade} />
    </div>
  );
}
