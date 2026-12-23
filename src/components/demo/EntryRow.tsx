import type { CoinMark as Mark } from "@/core/coinIcons";
import { CoinMark } from "./CoinMark";

/**
 * Something that happened in the account, as History and Wallet list it. On the second line the note on the right gives
 * way first, and whole, when it does not fit beside what is on the left; then the market does. The time is never cut.
 */
export function EntryRow({ mark, title, value, tone = "text-text-primary", detail, time, note, ...list }: {
  readonly mark: Mark;
  readonly title: string;
  readonly value: string;
  readonly tone?: string | undefined;
  readonly detail: string;
  readonly time?: string | undefined;
  readonly note?: string | undefined;
  readonly "data-settle"?: string | undefined;
  readonly "data-arriving"?: string | undefined;
}) {
  return (
    <li {...list} className="flex items-center gap-12">
      <CoinMark mark={mark} size={36} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="type-wide-label flex justify-between gap-12">
          <span className="min-w-0 break-words text-text-primary">{title}</span>
          <span className={`shrink-0 whitespace-nowrap ${tone}`}>{value}</span>
        </span>
        {/* One line high: a note that wraps to the next is out of sight, whole. */}
        <span className="type-wide-caption flex h-16 flex-wrap justify-between gap-x-12 overflow-hidden text-text-secondary">
          <span className="flex max-w-full min-w-0">
            <span className="truncate">{detail}</span>
            {time ? <span className="shrink-0 whitespace-pre">{` · ${time}`}</span> : null}
          </span>
          {note ? <span className="whitespace-nowrap">{note}</span> : null}
        </span>
      </span>
    </li>
  );
}
