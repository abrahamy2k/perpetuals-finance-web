import { Glyph } from "./Glyph";

/** "Last updated 6 min ago": minutes from one, seconds before that. */
export function lastUpdatedText(lastUpdate: number | undefined, now: number): string {
  if (lastUpdate === undefined) return "";
  const seconds = Math.max(0, Math.floor((now - lastUpdate) / 1000));
  return seconds < 60 ? `Last updated ${seconds} s ago.` : `Last updated ${Math.floor(seconds / 60)} min ago.`;
}

/** The Prices delayed banner: the feed is reconnecting and figures keep their last reading. */
export function StaleNote({ lastUpdate, now }: { readonly lastUpdate?: number | undefined; readonly now: number }) {
  return (
    <p role="status" className="demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-text-primary">
      <Glyph icon="/app/icons/ui/clock.svg" size={16} className="mt-2 shrink-0 text-text-secondary" />
      <span>
        Prices are delayed. Reconnecting.{lastUpdate !== undefined ? ` ${lastUpdatedText(lastUpdate, now)}` : ""}
      </span>
    </p>
  );
}

/** The feed never connected or dropped for good: the crossed out wifi, since the clock means delayed, and Try again. */
export function FeedErrorNote({ onRetry, className = "" }: { readonly onRetry: () => void; readonly className?: string }) {
  return (
    <div role="status" className={`demo-note flex items-center justify-between gap-12 rounded-[16px] px-16 py-12 ${className}`}>
      <span className="type-wide-caption flex gap-8 text-text-primary">
        <Glyph icon="/app/icons/ui/wifi-off.svg" size={16} className="mt-2 shrink-0 text-text-secondary" />
        Prices are not updating. Check your connection.
      </span>
      <button type="button" onClick={onRetry} className="type-brand-link min-h-44 shrink-0 px-8 text-brand-accent-soft">
        Try again
      </button>
    </div>
  );
}
