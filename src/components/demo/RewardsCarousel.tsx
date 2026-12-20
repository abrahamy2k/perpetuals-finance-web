"use client";

import Image from "next/image";
import type { PointerEvent } from "react";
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

/** Moves the card's specular light toward the pointer, so the glass reads as a lit surface. */
function followLight(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--light-x", `${((event.clientX - box.left) / box.width) * 100}%`);
  event.currentTarget.style.setProperty("--light-y", `${((event.clientY - box.top) / box.height) * 100}%`);
}

function resetLight(event: PointerEvent<HTMLElement>) {
  event.currentTarget.style.removeProperty("--light-x");
  event.currentTarget.style.removeProperty("--light-y");
}

/**
 * Your rewards as a snapping carousel: one card centred, its neighbours recede (scroll driven, so it
 * tracks the finger exactly), and the dots below say where you are and jump to a card.
 */
export function RewardsCarousel({ rewards, onOpen }: { readonly rewards: readonly Reward[]; readonly onOpen: (symbol: string) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = rail.current;
    if (root === null || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      { root, threshold: 0.6 },
    );
    for (const slide of root.querySelectorAll<HTMLElement>("[data-index]")) observer.observe(slide);
    return () => observer.disconnect();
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
        <ul className="flex w-max items-center gap-12 py-8">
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
                onPointerMove={followLight}
                onPointerLeave={resetLight}
                className="demo-glass-card demo-glass-lit flex h-[120px] w-full items-center gap-12 rounded-[24px] py-8 pr-20 pl-12 text-left focus-visible:outline-2 focus-visible:outline-brand-accent"
              >
                <span className="demo-carousel-art shrink-0">
                  <Image
                    src={reward.art}
                    alt=""
                    width={Math.round(reward.width * 1.33)}
                    height={Math.round(reward.height * 1.33)}
                    className={reward.flip ? "-scale-x-100" : undefined}
                    style={{ width: reward.width * 1.33, height: reward.height * 1.33, objectFit: "cover" }}
                  />
                </span>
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
