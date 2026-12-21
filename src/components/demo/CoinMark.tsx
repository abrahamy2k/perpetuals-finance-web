import type { CoinMark as Mark } from "@/core/coinIcons";

/**
 * Coin mark on its plate (`color/surface/tint-strong-opaque`), as the Figma Coin component:
 * the MIT web3icons mark from /coins, or the neutral monogram where no licensed mark exists.
 */
export function CoinMark({ mark, size }: { readonly mark: Mark; readonly size: 24 | 32 | 36 | 40 }) {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-tint-strong-opaque"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {mark.kind === "icon" ? (
        // eslint-disable-next-line @next/next/no-img-element -- static SVG from /public, no optimisation needed
        <img src={mark.icon.src} alt="" width={size} height={size} className="block size-full" />
      ) : (
        <span className="type-wide-ticker text-text-primary" style={{ fontSize: size / 2 }}>
          {mark.letter}
        </span>
      )}
    </span>
  );
}

/** Every coin page's title: the logo and the ticker, nothing else, so Market, Ticket and Position read alike. */
export function CoinTitle({ mark, ticker, subtitle }: { readonly mark: Mark; readonly ticker: string; readonly subtitle?: string | undefined }) {
  return (
    <div className="flex items-center justify-center gap-8">
      <CoinMark mark={mark} size={24} />
      {subtitle ? (
        // Two line title (flows.md §4 T1, v2.6): the ticker, then the mark price under it.
        <span className="flex flex-col items-start">
          <h1 className="type-wide-ticker text-text-primary">{ticker}</h1>
          <span className="type-wide-caption text-text-secondary tabular-nums">{subtitle}</span>
        </span>
      ) : (
        <h1 className="type-wide-ticker text-text-primary">{ticker}</h1>
      )}
    </div>
  );
}
