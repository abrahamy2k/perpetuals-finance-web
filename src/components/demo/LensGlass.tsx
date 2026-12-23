"use client";

import { useEffect, useRef } from "react";
import { buildLens, lightMap, paintLens, type Lens, type LightMap } from "@/glass/homeLens";
import { color } from "@/tokens/tokens";

const PICTURE = { src: "/app/bg-home-top.png", columns: 134, rows: 217 } as const;
/** Points for each px. The light is soft: half of them look the same and cost a quarter. */
const DENSITY = 0.5;
const CANVAS = [1, 3, 5].map((at) => Number.parseInt(color["bg-canvas"].hex.slice(at, at + 2), 16) / 255) as [number, number, number];

interface Pane {
  readonly canvas: HTMLCanvasElement;
  size?: string;
  lens?: Lens;
  image?: ImageData;
  /** Where it was painted last. */
  place?: string;
}

const panes = new Set<Pane>();
let light: LightMap | undefined;
let reading = false;
let frame = 0;

/** Reads the picture of the light once, for every pane. */
async function readLight(): Promise<void> {
  if (reading) return;
  reading = true;
  const image = new Image();
  image.src = PICTURE.src;
  try {
    await image.decode();
  } catch {
    // Without it the cards are dark glass, and the next one tries again.
    reading = false;
    return;
  }
  const small = document.createElement("canvas");
  small.width = PICTURE.columns;
  small.height = PICTURE.rows;
  const context = small.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, small.width, small.height);
  light = lightMap(small.width, small.height, context.getImageData(0, 0, small.width, small.height).data, CANVAS);
  ask();
}

function paint(): void {
  frame = 0;
  const field = document.querySelector("[data-field] img")?.getBoundingClientRect();
  if (!light || !field || field.height === 0) return;
  for (const pane of panes) {
    const { canvas } = pane;
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || box.bottom < 0 || box.right < 0 || box.top > window.innerHeight || box.left > window.innerWidth) continue;
    const [width, height] = [canvas.offsetWidth, canvas.offsetHeight];
    const size = `${width} ${height}`;
    if (pane.size !== size || !pane.lens || !pane.image) {
      pane.size = size;
      pane.lens = buildLens(width, height, DENSITY);
      pane.image = new ImageData(pane.lens.columns, pane.lens.rows);
      canvas.width = pane.lens.columns;
      canvas.height = pane.lens.rows;
      delete pane.place;
    }
    const place = `${box.left - field.left} ${box.top - field.top} ${field.width}`;
    if (pane.place === place) continue;
    pane.place = place;
    paintLens(pane.lens, light, { x: field.left - box.left, y: field.top - box.top, width: field.width, height: field.height }, CANVAS, pane.image.data);
    canvas.getContext("2d")?.putImageData(pane.image, 0, 0);
  }
}

function ask(): void {
  if (!frame) frame = requestAnimationFrame(paint);
}

/** What can move a card over the light, or the light itself: a scroll on any axis, a resize, the end of an entrance. */
const MOVES = ["scroll", "resize", "animationend", "transitionend"] as const;

/** The glass, under what stands on the card. The card is `demo-lens-card`, which says where its words are. */
export function LensGlass() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const pane: Pane = { canvas };
    panes.add(pane);
    if (light) ask();
    else void readLight();
    const sized = new ResizeObserver(ask);
    sized.observe(canvas);
    for (const move of MOVES) window.addEventListener(move, ask, { capture: true, passive: true });
    return () => {
      panes.delete(pane);
      sized.disconnect();
      for (const move of MOVES) window.removeEventListener(move, ask, { capture: true });
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="demo-lens" />;
}
