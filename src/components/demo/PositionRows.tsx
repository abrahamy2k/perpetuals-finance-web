"use client";

import type { CSSProperties } from "react";
import { coinMark } from "@/core/coinIcons";
import { distanceText, rowStateLabel } from "@/core/copy";
import { effectiveLeverage, liquidationPrice, signedDollars, signedPercent } from "@/core/format";
import type { PositionSnapshot } from "@/core/position";
import type { HeldRow } from "@/core/positionRows";
import { CoinMark } from "./CoinMark";
import { DangerGlyph } from "./Sheet";

const BUTTON = "flex w-full rounded-[20px] text-left focus-visible:outline-2 focus-visible:outline-brand-accent";
const CARD = `${BUTTON} demo-glass-card flex-col p-16`;
const QUIET = `${BUTTON} min-h-[64px] items-center gap-12 px-16 py-[14px]`;

/** Under the reading, in grey: a close or margin still being checked, or what tells two alike positions apart. */
export interface RowNote {
  readonly text: string;
  readonly checking: boolean;
}

function toneOf(snapshot: PositionSnapshot): string {
  const pnl = snapshot.unrealisedPnL;
  return pnl.isZero() ? "text-text-secondary" : pnl.isPositive() ? "text-text-gain" : "text-text-loss";
}

function Side({ snapshot }: { readonly snapshot: PositionSnapshot }) {
  return (
    <span className="type-wide-caption text-text-secondary">
      {snapshot.position.direction === "long" ? "Long" : "Short"} {effectiveLeverage(snapshot.effectiveLeverage)}
    </span>
  );
}

function Result({ snapshot }: { readonly snapshot: PositionSnapshot }) {
  const tone = toneOf(snapshot);
  return (
    <span className="demo-position-result flex shrink-0 flex-col items-end whitespace-nowrap">
      <span className={`type-wide-price ${tone}`}>{signedDollars(snapshot.unrealisedPnL)}</span>
      <span className={`type-wide-change ${tone}`}>{signedPercent(snapshot.returnOnMargin)}</span>
    </span>
  );
}

function Note({ note }: { readonly note: RowNote }) {
  return <span className={`${note.checking ? "type-wide-caption" : "type-wide-change"} text-text-secondary`}>{note.text}</span>;
}

/** Caution or Danger: a card, and the distance is its headline. */
function CardContent({ snapshot, note }: { readonly snapshot: PositionSnapshot; readonly note?: RowNote | undefined }) {
  const { position } = snapshot;
  const label = rowStateLabel(snapshot.assessment);
  return (
    <>
      <span className="demo-position-head flex w-full items-start justify-between gap-12">
        <span className="flex min-w-0 items-start gap-8 whitespace-nowrap">
          <span className="demo-position-coin flex">
            <CoinMark mark={coinMark(position.marketSymbol.replace(/-USD$/, ""))} size={24} />
          </span>
          {/* On a card too narrow for one line the side goes under the market. */}
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-8">
            <span className="type-wide-ticker leading-[24px] text-text-primary">{position.marketSymbol}</span>
            <Side snapshot={snapshot} />
          </span>
        </span>
        <span className="mt-2 flex">
          <Result snapshot={snapshot} />
        </span>
      </span>
      <span data-new-form className="mt-6 flex flex-col">
        <span className="flex min-w-0 flex-wrap items-center gap-x-[10px] whitespace-nowrap">
          <span className="type-wide-figure text-text-primary">{distanceText(snapshot.risk.distanceToLiquidation, snapshot.liquidationPrice)}</span>{" "}
          <span className="type-wide-caption flex flex-col text-text-secondary">
            <span>to liquidation</span>{" "}
            <span>at {liquidationPrice(snapshot.liquidationPrice, position.direction)}</span>
          </span>
        </span>
        {/* The word is what the price says now. On its way back out of Caution the card stays, with this line empty. */}
        <span className="type-wide-caption mt-[10px] flex min-h-16 items-center gap-6 text-text-secondary">
          {label ? <span className="sr-only">· </span> : null}
          {snapshot.assessment.state === "danger" ? (
            <>
              <DangerGlyph className="shrink-0" />
              <span className="text-risk-danger">{label}</span>
            </>
          ) : (
            label
          )}
        </span>
      </span>
      {note ? (
        <span className="mt-6 flex">
          <Note note={note} />
        </span>
      ) : null}
    </>
  );
}

/** Safe: two quiet lines. The liquidation price is one tap away, and on the card the moment it leaves Safe. */
function QuietContent({ snapshot, note }: { readonly snapshot: PositionSnapshot; readonly note?: RowNote | undefined }) {
  const { position } = snapshot;
  return (
    <>
      <span className="demo-position-coin demo-position-coin-row flex">
        <CoinMark mark={coinMark(position.marketSymbol.replace(/-USD$/, ""))} size={36} />
      </span>
      <span className="demo-position-head flex min-w-0 flex-1 items-center justify-between gap-12">
        <span className="flex min-w-0 flex-col whitespace-nowrap">
          <span className="flex flex-wrap items-baseline gap-x-6">
            <span className="type-wide-card-title leading-[20px] text-text-primary">{position.marketSymbol}</span>
            <Side snapshot={snapshot} />
          </span>{" "}
          <span data-new-form className="type-wide-caption text-text-secondary">
            <span className="text-text-primary tabular-nums">{distanceText(snapshot.risk.distanceToLiquidation, snapshot.liquidationPrice)}</span> to liquidation
          </span>
          {note ? (
            <span className="mt-4 flex">
              <Note note={note} />
            </span>
          ) : null}
        </span>
        <Result snapshot={snapshot} />
      </span>
    </>
  );
}

/**
 * Open positions, riskiest first. The state decides the form: Caution and Danger are cards, Safe ones share one
 * quiet group under them. All of them are one list, so a position that changes form keeps its place in the
 * reading order, and the keyboard's focus.
 */
export function PositionRows({
  rows,
  snapshots,
  noteFor,
  arriving,
  closing,
  gone = false,
  onOpen,
}: {
  readonly rows: readonly HeldRow[];
  readonly snapshots: readonly PositionSnapshot[];
  readonly noteFor: (snapshot: PositionSnapshot) => RowNote | undefined;
  readonly arriving?: string | undefined;
  /** Closed just now: its row is still drawn, answers nothing, and fades once `gone`. */
  readonly closing?: string | undefined;
  readonly gone?: boolean;
  readonly onOpen: (id: string) => void;
}) {
  const byId = new Map(snapshots.map((snapshot) => [snapshot.position.id, snapshot]));
  const shown = rows.flatMap((row) => {
    const snapshot = byId.get(row.id);
    return snapshot ? [{ id: row.id, quiet: row.state === "safe", snapshot }] : [];
  });
  const cards = shown.filter((row) => !row.quiet).length;
  const quiet = shown.length - cards;
  const leaves = (id: string) => gone && id === closing;
  const gap = (index: number) => (index > 0 && index <= cards ? "mt-12" : "");
  const line = (start: number, span = 1): CSSProperties => ({ gridRow: `${start + 1} / span ${span}` });
  return (
    <ul className="demo-position-list grid grid-cols-[minmax(0,1fr)]">
      {shown.map((row, index) => {
        const Content = row.quiet ? QuietContent : CardContent;
        return (
          <li
            key={row.id}
            data-settle={row.id}
            inert={row.id === closing}
            data-leaving={leaves(row.id) ? "" : undefined}
            data-form={row.quiet ? "row" : "card"}
            data-divided={row.quiet && index > cards ? "" : undefined}
            className={`relative z-[1] col-start-1 ${gap(index)} ${row.id === arriving ? "demo-row-arrive" : ""}`}
            style={line(index)}
          >
            <button type="button" onClick={() => onOpen(row.id)} className={row.quiet ? QUIET : CARD}>
              <Content snapshot={row.snapshot} note={noteFor(row.snapshot)} />
            </button>
          </li>
        );
      })}
      {quiet > 0 ? (
        <li key="ground" role="presentation" aria-hidden="true" data-settle="ground" data-form="ground" data-leaving={shown.slice(cards).every((row) => leaves(row.id)) ? "" : undefined} className={`pointer-events-none relative col-start-1 ${gap(cards)}`} style={line(cards, quiet)}>
          <span className="demo-quiet-group absolute inset-x-0 top-0 h-full rounded-[20px]" />
        </li>
      ) : null}
    </ul>
  );
}
