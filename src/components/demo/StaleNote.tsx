import { Glyph } from "./Glyph";

/** "Last updated 6 min ago": minutes from one, seconds before that. */
export function lastUpdatedText(lastUpdate: number | undefined, now: number): string {
  if (lastUpdate === undefined) return "";
  const seconds = Math.max(0, Math.floor((now - lastUpdate) / 1000));
  return seconds < 60 ? `Last updated ${seconds} s ago.` : `Last updated ${Math.floor(seconds / 60)} min ago.`;
}

/** What is wrong with the prices of a screen. `stale`: reconnecting, so figures keep their last reading. */
export type FeedStatus =
  | { readonly kind: "stale"; readonly lastUpdate?: number | undefined }
  /** They never came, or are gone for good: only a new try brings them back. */
  | { readonly kind: "error"; readonly onRetry: () => void };

/** One banner for each cause, the same on every screen that shows prices. */
export function FeedNote({ status, now, className = "" }: { readonly status: FeedStatus | undefined; readonly now: number; readonly className?: string }) {
  if (!status) return null;
  if (status.kind === "stale") {
    return (
      <p role="status" className={`demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-text-primary ${className}`}>
        <Glyph icon="/app/icons/ui/clock.svg" size={16} className="mt-2 shrink-0 text-text-secondary" />
        <span>
          Prices are delayed. Reconnecting.{status.lastUpdate !== undefined ? ` ${lastUpdatedText(status.lastUpdate, now)}` : ""}
        </span>
      </p>
    );
  }
  return (
    <div role="status" className={`demo-note flex items-center justify-between gap-12 rounded-[16px] px-16 py-12 ${className}`}>
      <span className="type-wide-caption flex gap-8 text-text-primary">
        <Glyph icon="/app/icons/ui/wifi-off.svg" size={16} className="mt-2 shrink-0 text-text-secondary" />
        Prices are not updating. Check your connection.
      </span>
      <button type="button" onClick={status.onRetry} className="type-brand-link min-h-44 shrink-0 px-8 text-brand-accent-soft">
        Try again
      </button>
    </div>
  );
}

/** Over the buttons that wait for prices, on a position and on a market. */
export const TRADING_PAUSED = "Trading is paused until prices update.";
