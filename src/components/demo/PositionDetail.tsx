"use client";

import { useEffect, useState } from "react";
import type { RestingOrder } from "@/core/account";
import type { PendingWrite } from "@/core/pending";
import type { OrderPreview } from "@/core/ticket";
import { coinMark } from "@/core/coinIcons";
import { hasLiquidationPrice, liquidationText } from "@/core/copy";
import type { Decimal } from "@/core/decimal";
import { dollars, effectiveLeverage, fundingPercent, liquidationPrice, price, riskPercent, signedDollars, signedPercent } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { returnForPrice, returnText } from "@/core/autoCloseForm";
import type { PositionSnapshot } from "@/core/position";
import { CoinTitle } from "./CoinMark";
import { DistanceReading } from "./DistanceMeter";
import { Glyph } from "./Glyph";
import { CancelOrderDialog, HistoryList } from "./PositionsScreen";
import type { ChartSeries } from "./liveFeed";
import { wholeFigure } from "./Sheet";
import { ChartOf } from "./PriceChart";
import type { FeedStatus } from "./StaleNote";
import { FeedNote, TRADING_PAUSED } from "./StaleNote";
import { EndingContent } from "./Ending";
import { FieldSlice } from "./Field";
import type { ClosedSummary } from "./endings";
import { closedWords } from "./endings";
import { CLOSED_MS, reducedMotion } from "./motion";

export interface PositionDetailProps {
  readonly snapshot: PositionSnapshot | undefined;
  /** The last reading of a position closed just now, on this screen: it fades before the summary. */
  readonly last?: PositionSnapshot | undefined;
  /** Shown in place of the position once it is closed in full. */
  readonly closed: ClosedSummary | undefined;
  readonly fundingRatePerHour: Decimal | undefined;
  /** The market's move over a day, shown under the meter while no warning applies. */
  readonly dayMove?: string | undefined;
  readonly activity: readonly HistoryEntry[];
  readonly now: number;
  readonly onBack: () => void;
  readonly onAddMargin: () => void;
  readonly onClose: () => void;
  readonly onEditAutoClose: () => void;
  readonly chart: ChartSeries | undefined;
  readonly onRetryChart: () => void;
  readonly status: FeedStatus | undefined;
  /** A close or margin on this position is still being checked: the banner says so and writes pause. */
  readonly pendingNote?: string | undefined;
  /** An unknown open with no position yet: a pending order (order rows, no meter, no actions). */
  readonly pendingOrder?: PendingWrite | undefined;
  /** A limit that rests: the same rows, and Cancel order. */
  readonly restingOrder?: RestingOrder | undefined;
  /** Its cancel is being checked. */
  readonly cancelPending?: boolean | undefined;
  readonly onCancelOrder?: ((id: string) => void) | undefined;
}

/** Position detail. */
export function PositionDetail({
  snapshot,
  last,
  closed,
  fundingRatePerHour,
  dayMove,
  activity,
  now,
  onBack,
  onAddMargin,
  onClose,
  onEditAutoClose,
  chart,
  onRetryChart,
  status,
  pendingNote,
  pendingOrder,
  restingOrder,
  cancelPending = false,
  onCancelOrder,
}: PositionDetailProps) {
  const [asking, setAsking] = useState(false);
  const stale = status !== undefined;
  const pendingOpen = pendingOrder && (pendingOrder.kind === "open" || pendingOrder.kind === "limit") ? pendingOrder : undefined;
  const order = pendingOpen ?? restingOrder;
  // Closed while this screen was open: its reading fades first. The footer is already Done.
  const [faded, setFaded] = useState(() => snapshot === undefined || reducedMotion());
  const fading = snapshot === undefined && closed !== undefined && last !== undefined && !faded;
  useEffect(() => {
    if (!fading) return undefined;
    const timer = window.setTimeout(() => setFaded(true), CLOSED_MS.summary);
    return () => window.clearTimeout(timer);
  }, [fading]);
  const reading = snapshot ?? (fading ? last : undefined);
  const symbol = snapshot?.position.marketSymbol ?? closed?.marketSymbol ?? order?.preview.marketSymbol ?? "";
  const ended = !reading && closed !== undefined;
  const paused = stale || pendingNote !== undefined;
  const asset = symbol.replace(/-USD$/, "");

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col">
      {/* An ending has its own title, and Done goes where Back would. */}
      {ended ? null : (
      <header data-ending={fading ? "" : undefined} className="grid h-[72px] shrink-0 grid-cols-[44px_1fr_44px] items-center gap-8 px-16 pt-[28px]">
        <button type="button" onClick={onBack} aria-label="Back" className="demo-glass flex size-44 items-center justify-center rounded-full text-icon-primary">
          <Glyph icon="/app/icons/ui/chevron-left.svg" size={22} />
        </button>
        <CoinTitle
          mark={coinMark(asset)}
          ticker={asset}
          subtitle={reading && `${reading.position.direction === "long" ? "Long" : "Short"} ${effectiveLeverage(reading.effectiveLeverage)}`}
        />
      </header>
      )}

      {reading ? (
        <Open
          ending={fading}
          pendingNote={pendingNote}
          snapshot={reading}
          fundingRatePerHour={fundingRatePerHour}
          dayMove={dayMove}
          activity={activity}
          now={now}
          onEditAutoClose={onEditAutoClose}
          chart={chart}
          onRetryChart={onRetryChart}
          status={status}
        />
      ) : closed ? (
        <main id="main" className={`flex flex-1 flex-col ${last ? "demo-row-in" : ""}`}>
          <EndingContent as="h1" words={closedWords(closed)} />
        </main>
      ) : order ? (
        <OrderDetail preview={order.preview} note={pendingOpen ? checkingText(pendingOpen) : cancelPending ? "Checking your cancel" : undefined} pending={pendingOpen !== undefined} />
      ) : null}

      {/*
        The action bar: a 24 px fade, then an opaque band with the paused line, then the
        actions. Paused actions are hollow and identical, stay focusable and say why through the band.
      */}
      {pendingOpen && !snapshot && !closed ? null : restingOrder && !snapshot && !closed ? (
        <footer data-banner-anchor className="sticky bottom-0 flex flex-col px-16 pt-24 pb-32">
          <FieldSlice at="foot" />
          <button
            type="button"
            onClick={() => setAsking(true)}
            disabled={cancelPending}
            className="demo-glass type-brand-button h-[50px] rounded-full text-text-primary disabled:text-text-muted"
          >
            Cancel order
          </button>
          <CancelOrderDialog order={asking ? restingOrder : undefined} onCancelOrder={(id) => onCancelOrder?.(id)} onClose={() => setAsking(false)} />
        </footer>
      ) : (
      <footer data-banner-anchor className={`${ended ? "demo-ending-foot" : ""} sticky bottom-0 flex flex-col px-16 pt-24 pb-32`}>
        <FieldSlice at="foot" />
        {snapshot && stale ? (
          <p id="trading-paused" className="type-wide-label pt-12 pb-8 text-center text-text-secondary">
            {TRADING_PAUSED}
          </p>
        ) : null}
        <div className="flex gap-12">
          {snapshot ? (
            <>
              <ActionButton paused={paused} reason={stale ? "trading-paused" : pendingNote ? "write-pending" : undefined} primary onClick={onAddMargin}>
                Add margin
              </ActionButton>
              <ActionButton paused={paused} reason={stale ? "trading-paused" : pendingNote ? "write-pending" : undefined} onClick={onClose}>
                Close
              </ActionButton>
            </>
          ) : (
            <button type="button" onClick={onBack} className="demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary">
              Done
            </button>
          )}
        </div>
      </footer>
      )}
    </div>
  );
}

function Open({
  ending,
  snapshot,
  fundingRatePerHour,
  dayMove,
  activity,
  now,
  onEditAutoClose,
  chart,
  onRetryChart,
  status,
  pendingNote,
}: {
  readonly ending: boolean;
  readonly pendingNote?: string | undefined;
  readonly snapshot: PositionSnapshot;
  readonly fundingRatePerHour: Decimal | undefined;
  readonly dayMove: string | undefined;
  readonly activity: readonly HistoryEntry[];
  readonly now: number;
  readonly onEditAutoClose: () => void;
  readonly chart: ChartSeries | undefined;
  readonly onRetryChart: () => void;
  readonly status: FeedStatus | undefined;
}) {
  const { position } = snapshot;
  const [opened] = useState(position.size);
  /** A part was closed on this screen: what it changed shows its new value once, by fading in. */
  const resized = !opened.equals(position.size);
  const state = snapshot.assessment.state;
  const pnl = snapshot.unrealisedPnL;
  const tone = pnl.isZero() ? "text-text-secondary" : pnl.isPositive() ? "text-text-gain" : "text-text-loss";
  // Returns on the margin now, as the PnL percent above them.
  const basis = {
    direction: position.direction,
    referencePrice: snapshot.markPrice,
    leverage: position.leverage,
    liquidationPrice: snapshot.liquidationPrice,
    entryPrice: position.entryPrice,
    size: position.size,
    margin: position.margin,
  };

  return (
    <main id="main" inert={ending} data-ending={ending ? "" : undefined} className="flex flex-1 flex-col gap-24 px-16 pt-16 pb-24">
      <FeedNote status={status} now={now} />
      {pendingNote ? (
        <p id="write-pending" role="status" className="demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-text-secondary">
          <Glyph icon="/app/icons/ui/clock.svg" size={16} className="mt-2 shrink-0" />
          <span>{pendingNote}</span>
        </p>
      ) : null}
      <section aria-label="Distance to liquidation" className="demo-glass-card rounded-[20px] px-16 py-16">
        <DistanceReading
          distance={snapshot.risk.distanceToLiquidation}
          assessment={snapshot.assessment}
          liquidation={snapshot.liquidationPrice}
          direction={position.direction}
          entryGap={snapshot.entryGap}
          dayMove={dayMove}
        />
      </section>

      <section aria-label="Unrealised PnL" className="flex flex-wrap items-baseline justify-between gap-x-16">
        <p className="type-wide-label text-text-secondary">
          Unrealised PnL<span className="sr-only">, before fees</span>
        </p>
        <p key={position.size.toString()} className={`flex items-baseline gap-8 whitespace-nowrap ${tone} ${resized ? "demo-resized" : ""}`}>
          <span className="type-wide-banner">{signedDollars(pnl)}</span>
          <span className="type-wide-caption">{signedPercent(snapshot.returnOnMargin)}</span>
        </p>
      </section>
      <ChartOf
        chart={chart}
        onRetry={onRetryChart}
        now={now}
        label={`${position.marketSymbol} price`}
        stale={status !== undefined}
        references={{
          entry: position.entryPrice,
          liquidation: snapshot.liquidationPrice,
          mark: snapshot.markPrice,
          direction: position.direction,
          danger: state === "danger",
        }}
      />

      <section aria-labelledby="position-title" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
        <h2 id="position-title" className="type-wide-section text-text-primary">
          Position
        </h2>
        <dl className="flex flex-col gap-12">
          <Row key={`size ${position.size.toString()}`} fresh={resized} term="Size" detail={dollars(position.size)} />
          <Row key={`margin ${position.size.toString()}`} fresh={resized} term="Margin" detail={dollars(position.margin)} />
          <Row term="Entry price" detail={price(position.entryPrice)} />
          <Row term="Mark price" detail={price(snapshot.markPrice)} />
          <Row term="Liquidation price" detail={liquidationText(snapshot.liquidationPrice, position.direction)} />
          {fundingRatePerHour ? <Row term="Funding" detail={`${fundingPercent(fundingRatePerHour)} per hour`} /> : null}
        </dl>
      </section>

      <section aria-labelledby="auto-close-heading" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
        <div className="flex items-center justify-between">
          <h2 id="auto-close-heading" className="type-wide-section text-text-primary">
            Auto close
          </h2>
          <button
            type="button"
            onClick={onEditAutoClose}
            disabled={pendingNote !== undefined}
            className="type-brand-link min-h-44 px-8 text-brand-accent-soft disabled:text-text-muted"
          >
            {position.autoClose.takeProfit || position.autoClose.stopLoss ? "Edit" : "Set"}
          </button>
        </div>
        {position.autoClose.takeProfit || position.autoClose.stopLoss ? (
          <dl className="flex flex-col gap-12">
            {position.autoClose.takeProfit ? (
              <Row term="Take profit" detail={`${price(position.autoClose.takeProfit)} (${returnText(returnForPrice(position.autoClose.takeProfit, basis)).replace(".00", "")})`} />
            ) : null}
            {position.autoClose.stopLoss ? (
              <Row term="Stop loss" detail={`${price(position.autoClose.stopLoss)} (${returnText(returnForPrice(position.autoClose.stopLoss, basis)).replace(".00", "")})`} />
            ) : null}
          </dl>
        ) : (
          <p className="type-wide-caption text-text-secondary">No take profit or stop loss.</p>
        )}
      </section>

      {activity.length > 0 ? (
        <section aria-labelledby="activity-title" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
          <h2 id="activity-title" className="type-wide-section text-text-primary">
            Recent activity
          </h2>
          <HistoryList entries={activity} now={now} />
        </section>
      ) : null}
    </main>
  );
}

function Row({ term, detail, fresh = false }: { readonly term: string; readonly detail: string; readonly fresh?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className={`type-wide-label text-right text-text-primary max-[240px]:text-left ${wholeFigure(detail)} ${fresh ? "demo-resized" : ""}`}>{detail}</dd>
    </div>
  );
}

const checkingText = (pending: PendingWrite): string =>
  pending.status === "stillChecking" ? "Still checking. Do not place it again." : `Checking this order. It may have opened. ${dollars(pending.held)} is held until it clears.`;

/**
 * An order that has opened nothing: one whose answer did not come, or a limit that rests. No position is confirmed, so
 * no meter: the rows say what it would be, and where that would be liquidated.
 */
function OrderDetail({ preview: p, note, pending }: { readonly preview: OrderPreview; readonly note: string | undefined; readonly pending: boolean }) {
  const below = p.direction === "long" ? "below" : "above";
  return (
    <main id="main" className="flex flex-1 flex-col gap-24 px-16 pt-16 pb-24">
      {note ? (
        <p role="status" className="demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-text-secondary">
          <Glyph icon="/app/icons/ui/clock.svg" size={16} className="mt-2 shrink-0" />
          <span>{note}</span>
        </p>
      ) : null}
      <p className="type-wide-caption -mb-12 text-center text-text-secondary">
        {p.direction === "long" ? "Long" : "Short"} · {p.leverage}X · {pending ? "Pending" : `At ${price(p.entryPrice)}`}
      </p>
      <dl className="flex flex-col gap-12">
        <Row term="Margin" detail={dollars(p.margin)} />
        <Row term="Size" detail={dollars(p.size)} />
        <Row term="Liquidation if it opens" detail={hasLiquidationPrice(p.liquidationPrice) ? `${liquidationPrice(p.liquidationPrice, p.direction)} · ${riskPercent(p.distanceToLiquidation)} ${below}` : "None"} />
        <Row term="Fee" detail={dollars(p.fee)} />
      </dl>
    </main>
  );
}

/**
 * Add margin and Close. Paused: no glass, a 1 px subtle outline and the muted
 * label (5.3:1), the same for both; still focusable with `aria-disabled`, described by the reason.
 */
function ActionButton({
  paused,
  reason,
  primary = false,
  onClick,
  children,
}: {
  readonly paused: boolean;
  readonly reason?: string | undefined;
  readonly primary?: boolean;
  readonly onClick: () => void;
  readonly children: string;
}) {
  if (paused) {
    return (
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={reason}
        onClick={(event) => event.preventDefault()}
        className="type-brand-button h-[50px] flex-1 cursor-not-allowed rounded-full border border-border-subtle bg-transparent text-text-muted"
      >
        {children}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        primary
          ? "type-brand-button h-[50px] flex-1 rounded-full bg-fill-primary text-text-primary hover:bg-fill-primary-pressed"
          : "demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary"
      }
    >
      {children}
    </button>
  );
}
