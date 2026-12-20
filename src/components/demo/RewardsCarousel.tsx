"use client";

import Image from "next/image";

export interface Reward {
  readonly amount: string;
  readonly label: string;
  readonly symbol: string;
  readonly art: string;
  readonly width: number;
  readonly height: number;
  readonly flip: boolean;
}

/**
 * Your rewards as a snapping carousel of the Figma reward cards: the centred card at full size, its
 * neighbours recede slightly (scroll driven, so it tracks the finger). No page indicator, by design.
 */
export function RewardsCarousel({
  rewards,
  onOpen,
}: {
  readonly rewards: readonly Reward[];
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
        {rewards.map((reward, index) => (
          <li
            key={reward.label}
            data-index={index}
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${rewards.length}`}
            className="demo-carousel-slide shrink-0"
          >
            <button
              type="button"
              onClick={() => onOpen(reward.symbol)}
              className="demo-glass-card flex items-center gap-4 rounded-[24px] py-8 pr-16 pl-4 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
            >
              <Image
                src={reward.art}
                alt=""
                width={Math.round(reward.width)}
                height={reward.height}
                className={reward.flip ? "-scale-x-100" : undefined}
                style={{
                  width: reward.width,
                  height: reward.height,
                  objectFit: "cover",
                }}
              />
              <span className="flex flex-col gap-8">
                <span className="type-wide-card-title text-text-primary">
                  {reward.amount}
                </span>
                <span className="type-wide-caption text-text-secondary">
                  {reward.label}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
