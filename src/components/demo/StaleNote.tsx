import { Glyph } from "./Glyph";

/** "Last updated 6 min ago" (flows.md §8): minutes from one, seconds before that. */
export function lastUpdatedText(lastUpdate: number | undefined, now: number): string {
  if (lastUpdate === undefined) return "";
  const seconds = Math.max(0, Math.floor((now - lastUpdate) / 1000));
  return seconds < 60 ? `Last updated ${seconds} s ago.` : `Last updated ${Math.floor(seconds / 60)} min ago.`;
}

/** The Prices delayed banner (P1, P2, M2): the feed is reconnecting and figures keep their last reading. */
export function StaleNote({ lastUpdate, now }: { readonly lastUpdate?: number | undefined; readonly now: number }) {
  return (
    <p role="status" className="demo-note type-wide-caption flex gap-8 rounded-[16px] px-16 py-12 text-text-secondary">
      <Glyph icon="/app/icons/ui/clock.svg" size={16} className="mt-2 shrink-0" />
      <span>
        Prices are delayed. Reconnecting.{lastUpdate !== undefined ? ` ${lastUpdatedText(lastUpdate, now)}` : ""}
      </span>
    </p>
  );
}
