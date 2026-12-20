"use client";

import { coinMark } from "@/core/coinIcons";
import type { Decimal } from "@/core/decimal";
import { dollars, fundingPercent, leverage, liquidationPrice, price, riskPercent, signedDollars, signedPercent } from "@/core/format";
import type { HistoryEntry } from "@/core/history";
import { returnForPrice, returnText } from "@/core/autoCloseForm";
import type { PositionSnapshot } from "@/core/position";
import { CoinMark } from "./CoinMark";
import { MeterTrack, StateWord } from "./DistanceMeter";
import { Glyph } from "./Glyph";
import { HistoryList } from "./PositionsScreen";

/** Reason line on the detail (flows.md §3): only Caution and Danger carry one. */
const REASON = { safe: undefined, caution: "Under 5% from liquidation.", danger: "Under 2% from liquidation." } as const;

/** Distance figure width and weight by state (Distance/Display at the state width). */
const DISPLAY_AXES = { safe: '"wdth" 125, "wght" 400', caution: '"wdth" 106, "wght" 520', danger: '"wdth" 88, "wght" 680' } as const;

export interface ClosedSummary {
  readonly marketSymbol: string;
  readonly direction: "long" | "short";
  readonly result: Decimal;
  readonly returned: Decimal;
}

export interface PositionDetailProps {
  readonly snapshot: PositionSnapshot | undefined;
  /** Shown in place of the position once it is closed in full. */
  readonly closed: ClosedSummary | undefined;
  readonly fundingRatePerHour: Decimal | undefined;
  readonly activity: readonly HistoryEntry[];
  readonly now: number;
  readonly onBack: () => void;
  readonly onAddMargin: () => void;
  readonly onClose: () => void;
  readonly onEditAutoClose: () => void;
}

/** P2 Position detail (Figma 1506:2564 Safe, 1506:2758 Caution, 1506:2955 Danger, 1589:6439 Closed). */
export function PositionDetail({
  snapshot,
  closed,
  fundingRatePerHour,
  activity,
  now,
  onBack,
  onAddMargin,
  onClose,
  onEditAutoClose,
}: PositionDetailProps) {
  const symbol = snapshot?.position.marketSymbol ?? closed?.marketSymbol ?? "";
  const asset = symbol.replace(/-USD$/, "");
  const direction = snapshot?.position.direction ?? closed?.direction ?? "long";
  const side = direction === "long" ? "Long" : "Short";

  return (
    <div className="demo-screen relative isolate mx-auto flex min-h-dvh w-full max-w-[402px] flex-col bg-bg-canvas">
      <div aria-hidden="true" className="demo-ticket-field pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px]" />
      <header className="grid h-[72px] shrink-0 grid-cols-[44px_1fr_44px] items-center gap-8 px-16 pt-[28px]">
        <button type="button" onClick={onBack} aria-label="Back" className="demo-glass flex size-44 items-center justify-center rounded-full text-icon-primary">
          <Glyph icon="/app/icons/ui/chevron-left.svg" size={22} />
        </button>
        <div className="flex items-center justify-center gap-8">
          <span className="flex flex-col items-center">
            <h1 className="type-wide-ticker text-text-primary">{asset}</h1>
            <span className="type-wide-caption text-text-secondary">
              {side}
              {snapshot ? ` ${leverage(snapshot.position.leverage)}` : ""}
            </span>
          </span>
          <CoinMark mark={coinMark(asset)} size={24} />
        </div>
      </header>

      {snapshot ? (
        <Open snapshot={snapshot} fundingRatePerHour={fundingRatePerHour} activity={activity} now={now} onEditAutoClose={onEditAutoClose} />
      ) : closed ? (
        <main id="main" className="flex flex-1 flex-col items-center justify-center gap-8 px-16 text-center">
          <span className="mb-8 flex size-[52px] items-center justify-center rounded-full bg-surface-glass text-brand-accent-soft">
            <Glyph icon="/app/icons/ui/check.svg" size={24} />
          </span>
          <h2 className="type-brand-button text-text-primary">Closed</h2>
          <p className="type-wide-caption max-w-[300px] text-text-secondary">
            Result {signedDollars(closed.result)} after fees. {dollars(closed.returned)} returned to available.
          </p>
        </main>
      ) : null}

      <div className="sticky bottom-0 flex gap-12 px-16 pt-16 pb-32 demo-input-panel">
        {snapshot ? (
          <>
            <button type="button" onClick={onAddMargin} className="type-brand-button h-[50px] flex-1 rounded-full bg-fill-primary text-text-primary hover:bg-fill-primary-pressed">
              Add margin
            </button>
            <button type="button" onClick={onClose} className="demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary">
              Close
            </button>
          </>
        ) : (
          <button type="button" onClick={onBack} className="demo-glass type-brand-button h-[50px] flex-1 rounded-full text-text-primary">
            Done
          </button>
        )}
      </div>
    </div>
  );
}

function Open({
  snapshot,
  fundingRatePerHour,
  activity,
  now,
  onEditAutoClose,
}: {
  readonly snapshot: PositionSnapshot;
  readonly fundingRatePerHour: Decimal | undefined;
  readonly activity: readonly HistoryEntry[];
  readonly now: number;
  readonly onEditAutoClose: () => void;
}) {
  const { position } = snapshot;
  const state = snapshot.assessment.state;
  const pnl = snapshot.unrealisedPnL;
  const tone = pnl.isZero() ? "text-text-secondary" : pnl.isPositive() ? "text-text-gain" : "text-text-loss";
  const basis = { direction: position.direction, referencePrice: snapshot.markPrice, leverage: position.leverage, liquidationPrice: snapshot.liquidationPrice, entryPrice: position.entryPrice };
  const reason = REASON[state];

  return (
    <main id="main" className="flex flex-1 flex-col gap-24 px-16 pt-16 pb-24">
      <section aria-label="Distance to liquidation" className="demo-glass-card flex flex-col gap-8 rounded-[20px] px-16 py-16">
        <p className="flex items-baseline gap-8">
          <span className="demo-distance-figure text-[44px] leading-[52px] text-text-primary" style={{ fontVariationSettings: DISPLAY_AXES[state] }}>
            {riskPercent(snapshot.risk.distanceToLiquidation)}
          </span>
          <span className="type-body-default text-text-secondary">to liquidation</span>
        </p>
        <StateWord state={state} />
        {reason ? <p className="type-wide-caption text-text-secondary">{reason}</p> : null}
        <MeterTrack distance={snapshot.risk.distanceToLiquidation} state={state} entryGap={snapshot.entryGap} />
        <p className="type-wide-caption text-text-secondary">Liquidation at {liquidationPrice(snapshot.liquidationPrice, position.direction)}</p>
      </section>

      <section aria-label="Unrealised PnL" className="flex flex-col items-center gap-4">
        <p className="type-wide-caption text-text-secondary">Unrealised PnL, before fees</p>
        <p className="flex items-center gap-8">
          <span className={`type-wide-banner ${tone}`}>{signedDollars(pnl)}</span>
          <span className={`type-wide-caption rounded-full bg-surface-glass px-8 py-2 ${tone}`}>{signedPercent(snapshot.returnOnMargin)}</span>
        </p>
      </section>

      <section aria-labelledby="position-title" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
        <h2 id="position-title" className="type-wide-section text-text-primary">
          Position
        </h2>
        <dl className="flex flex-col gap-12">
          <Row term="Size" detail={dollars(position.size)} />
          <Row term="Margin" detail={dollars(position.margin)} />
          <Row term="Entry price" detail={price(position.entryPrice)} />
          <Row term="Mark price" detail={price(snapshot.markPrice)} />
          <Row term="Liquidation price" detail={liquidationPrice(snapshot.liquidationPrice, position.direction)} />
          {fundingRatePerHour ? <Row term="Funding" detail={`${fundingPercent(fundingRatePerHour)} per hour`} /> : null}
        </dl>
      </section>

      <section aria-labelledby="auto-close-heading" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
        <div className="flex items-center justify-between">
          <h2 id="auto-close-heading" className="type-wide-section text-text-primary">
            Auto close
          </h2>
          <button type="button" onClick={onEditAutoClose} className="type-brand-link min-h-44 px-8 text-brand-accent-soft">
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

      <section aria-labelledby="activity-title" className="flex flex-col gap-12 border-t border-border-subtle pt-16">
        <h2 id="activity-title" className="type-wide-section text-text-primary">
          Recent activity
        </h2>
        <HistoryList entries={activity} now={now} />
      </section>
    </main>
  );
}

function Row({ term, detail }: { readonly term: string; readonly detail: string }) {
  return (
    <div className="flex items-center justify-between gap-16">
      <dt className="type-wide-label text-text-secondary">{term}</dt>
      <dd className="type-wide-label text-right text-text-primary">{detail}</dd>
    </div>
  );
}
