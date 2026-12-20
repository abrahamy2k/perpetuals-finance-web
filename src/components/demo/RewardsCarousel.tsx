"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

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
 * neighbours recede slightly (scroll driven), and the dots below say where you are and jump to a card.
 */
export function RewardsCarousel({ rewards, onOpen }: { readonly rewards: readonly Reward[]; readonly onOpen: (symbol: string) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = rail.current;
    if (root === null) return;
    let frame = 0;
    // The active card is the one whose centre is nearest the rail's centre; at either end, the end card.
    const update = () => {
      frame = 0;
      const slides = [...root.querySelectorAll<HTMLElement>("[data-index]")];
      if (root.scrollLeft <= 1) return setActive(0);
      if (root.scrollLeft + root.clientWidth >= root.scrollWidth - 1) return setActive(slides.length - 1);
      const middle = root.getBoundingClientRect().left + root.clientWidth / 2;
      let best = 0;
      let distance = Number.POSITIVE_INFINITY;
      for (const [index, slide] of slides.entries()) {
        const box = slide.getBoundingClientRect();
        const gap = Math.abs(box.left + box.width / 2 - middle);
        if (gap < distance) [best, distance] = [index, gap];
      }
      setActive(best);
    };
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  function goTo(index: number) {
    const slide = rail.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    slide?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest", inline: "center" });
  }

  return (
    <div className="flex flex-col gap-12">
      <div
        ref={rail}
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
                  style={{ width: reward.width, height: reward.height, objectFit: "cover" }}
                />
                <span className="flex flex-col gap-8">
                  <span className="type-wide-card-title text-text-primary">{reward.amount}</span>
                  <span className="type-wide-caption text-text-secondary">{reward.label}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <ul aria-label="Choose a reward" className="flex justify-center gap-4">
        {rewards.map((reward, index) => (
          <li key={reward.label}>
            <button
              type="button"
              onClick={() => goTo(index)}
              aria-label={`Reward ${index + 1}: ${reward.label}`}
              aria-current={index === active ? "true" : undefined}
              className="group flex size-24 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-brand-accent"
            >
              <span className="demo-carousel-dot" data-active={index === active ? "true" : undefined} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
