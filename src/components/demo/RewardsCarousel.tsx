"use client";

import Image from "next/image";
import type { RewardCard } from "@/core/rewards";
import { LensGlass } from "./LensGlass";

/** The renders, by market. A paid card keeps its own. */
const ART: Readonly<Record<string, { readonly src: string; readonly width: number; readonly height: number; readonly flip?: boolean }>> = {
  "XRP-USD": { src: "/app/reward-xrp.png", width: 72.5, height: 72 },
  "JUP-USD": { src: "/app/reward-jup.png", width: 68.5, height: 72 },
  "ETH-USD": { src: "/app/banner-eth.png", width: 65, height: 72, flip: true },
  "DOT-USD": { src: "/app/reward-dot.png", width: 63.3, height: 72 },
};

/**
 * Your rewards as a snapping carousel of the Figma reward cards: the centred card at full size, its
 * neighbours recede slightly (scroll driven, so it tracks the finger). No page indicator, by design.
 */
export function RewardsCarousel({
  rewards,
  onOpen,
}: {
  readonly rewards: readonly RewardCard[];
  readonly onOpen: (symbol: string) => void;
}) {
  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label="Rewards"
      tabIndex={0}
      className="demo-rail demo-carousel overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-accent"
    >
      <ul className="flex h-[107px] w-max items-center gap-12">
        {rewards.map((reward, index) => {
          const art = ART[reward.marketSymbol];
          return (
            <li
              key={reward.marketSymbol}
              data-index={index}
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${rewards.length}`}
              className="demo-carousel-slide shrink-0"
            >
              <button
                type="button"
                onClick={() => onOpen(reward.marketSymbol)}
                data-words="trailing"
                className="demo-lens-card flex items-center gap-4 rounded-[24px] py-8 pr-16 pl-4 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
              >
                <LensGlass />
                {art ? (
                  <Image
                    src={art.src}
                    alt=""
                    width={Math.round(art.width)}
                    height={art.height}
                    className={art.flip ? "-scale-x-100" : undefined}
                    style={{ width: art.width, height: art.height, objectFit: "cover" }}
                  />
                ) : null}
                <span className="flex flex-col gap-8">
                  <span className="type-wide-card-title text-text-primary">
                    {reward.amount}
                  </span>{" "}
                  {/* "Paid" is shorter than the condition it replaces: the card keeps its width, so its neighbours stay. */}
                  <span className="demo-reserve type-wide-caption text-text-secondary" data-reserve={reward.condition}>
                    <span>{reward.label}</span>{" "}
                    {/* The card opens its market paid or not, so its name keeps the market. */}
                    {reward.paid ? <span className="sr-only">for trading {reward.marketSymbol.replace(/-USD$/, "")}</span> : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
