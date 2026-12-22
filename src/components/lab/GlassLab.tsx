"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { postToParent, subscribeToParent } from "@/embed/channel";
import * as Format from "@/core/format";
import { SAVED_DAY, savedMarkets } from "@/core/live";
import { DemoPriceWalk } from "@/core/priceWalk";
import { adaptStrength, meanLuminance } from "@/glass/adaptive";
import { isSoftwareRenderer } from "@/glass/detect";
import { displacementMap } from "@/glass/displacementMap";
import { getEnvironment, getServerEnvironment, subscribeEnvironment } from "@/glass/environmentStore";
import { FrameStats } from "@/glass/frameStats";
import type { Shape, Specimen } from "@/glass/geometry";
import { layoutSpecimen } from "@/glass/geometry";
import type { LabConfig, RendererRequest } from "@/glass/labConfig";
import { LensRenderer } from "@/glass/lensRenderer";
import type { GlassVariant } from "@/glass/material";
import { cssBlur, lensMaterial, VARIANT_NAMES, VARIANTS } from "@/glass/material";
import type { RendererId } from "@/glass/renderers";
import { availability, LADDER, RENDERERS, resolveRenderer } from "@/glass/renderers";
import type { SceneRow } from "@/glass/scene";
import { drawScene } from "@/glass/scene";
import type { AmbientToken } from "@/tokens/tokens";
import { archivo } from "@/app/fonts";
import { Segmented, Toggle } from "./Segmented";

/** The saved prices of the venue, as in the app's example prices: the study never invents one, and asks nobody for one. */
const MARKETS = savedMarkets();

/** Rows scroll on their own to stand in for a finger. Pixels per second. */
const SCROLL_SPEED = 28;
const PRICE_INTERVAL_MS = 1000;
const READOUT_INTERVAL_MS = 500;
const REFRACTION_PX = 14;

interface Readout {
  readonly p50: number;
  readonly p95: number;
  readonly fps: number;
  readonly longFrames: number;
  readonly work: number;
  readonly samples: number;
  readonly veil: number;
  readonly pixelRatio: number;
  readonly canvas: string;
}

interface SceneData {
  walk: DemoPriceWalk;
  rows: SceneRow[];
  scroll: number;
  merge: number;
  lastPrice: number;
}

function initialRows(): SceneRow[] {
  return MARKETS.map((market) => ({
    ticker: market.baseAsset,
    name: market.name,
    price: Format.price(market.price),
    change: market.change24h ? Format.signedPercent(market.change24h) : "",
    isGain: !market.change24h?.isNegative(),
  }));
}

interface GlassLabProps {
  readonly initial: LabConfig;
  readonly showControls: boolean;
}

export function GlassLab({ initial, showControls }: GlassLabProps) {
  const environment = useSyncExternalStore(subscribeEnvironment, getEnvironment, getServerEnvironment);
  const [request, setRequest] = useState<RendererRequest>(initial.renderer);
  const [specimen, setSpecimen] = useState<Specimen>(initial.specimen);
  const [variant, setVariant] = useState<GlassVariant>(initial.variant);
  const [ambientToken, setAmbient] = useState<AmbientToken>(initial.ambient);
  const [stress, setStress] = useState(initial.stress);
  const [merged, setMerged] = useState(initial.merged);
  const [transparencyChoice, setTransparencyChoice] = useState(initial.reduceTransparency);
  const [motionChoice, setMotionChoice] = useState(initial.reduceMotion);
  const [lensFailure, setLensFailure] = useState<string | undefined>(undefined);
  const [stage, setStage] = useState({ width: 402, height: 640 });
  const [readout, setReadout] = useState<Readout | undefined>(undefined);
  const [pausedByParent, setPausedByParent] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const sceneCanvasRef = useRef<HTMLCanvasElement>(null);
  const lensCanvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRefs = useRef(new Map<string, HTMLDivElement>());
  const sceneData = useRef<SceneData | null>(null);

  const reduceTransparency = transparencyChoice ?? environment?.systemReduceTransparency ?? false;
  const reduceMotion = motionChoice ?? environment?.systemReduceMotion ?? false;
  const capabilities = environment
    ? lensFailure
      ? { ...environment.capabilities, webgl2: false }
      : environment.capabilities
    : undefined;
  const resolution = capabilities ? resolveRenderer(request, capabilities, reduceTransparency) : { renderer: "solid" as const };
  const active: RendererId = resolution.renderer;
  const note = lensFailure && request === "lens" ? lensFailure : resolution.note;
  const restShapes = useMemo(() => layoutSpecimen(specimen, stage.width, stage.height, 0), [specimen, stage.width, stage.height]);

  // Stage size follows the layout.
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      setStage((current) => (current.width === width && current.height === height ? current : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The case page can pause the demo off screen and switch the material.
  useEffect(
    () =>
      subscribeToParent((message) => {
        if (message.type === "pf:pause") setPausedByParent(true);
        else if (message.type === "pf:resume") setPausedByParent(false);
        else if (message.value === "solid") setTransparencyChoice(true);
        else {
          setTransparencyChoice(false);
          setVariant(message.value);
        }
      }),
    [],
  );

  // Tell the case page which rung is running, and when the lens fails.
  useEffect(() => {
    if (environment) postToParent({ type: "pf:ready", renderer: active, path: window.location.pathname });
  }, [active, environment]);
  useEffect(() => {
    if (lensFailure) postToParent({ type: "pf:error", message: lensFailure, path: window.location.pathname });
  }, [lensFailure]);

  // The lens canvas can lose its context (GPU reset, too many contexts). Fall back, then recover.
  useEffect(() => {
    const canvas = lensCanvasRef.current;
    if (!canvas) return;
    const lost = (event: Event) => {
      event.preventDefault();
      setLensFailure("The WebGL context was lost, so the lab fell back one rung. It returns when the context is restored.");
    };
    const restored = () => setLensFailure(undefined);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
    };
  }, []);

  // One frame loop: scroll the rows, tick prices, animate the merge, draw the backdrop
  // and the material, measure. It pauses while the stage is off screen or hidden.
  useEffect(() => {
    const sceneCanvas = sceneCanvasRef.current;
    const lensCanvas = lensCanvasRef.current;
    const stageElement = stageRef.current;
    const context = sceneCanvas?.getContext("2d", { alpha: false });
    if (!sceneCanvas || !lensCanvas || !stageElement || !context) return;

    sceneData.current ??= {
      walk: new DemoPriceWalk(MARKETS, 7n),
      rows: initialRows(),
      scroll: 0,
      merge: merged ? 1 : 0,
      lastPrice: 0,
    };
    const data = sceneData.current;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = stage;
    sceneCanvas.width = Math.round(width * pixelRatio);
    sceneCanvas.height = Math.round(height * pixelRatio);

    let lens: LensRenderer | undefined;
    if (active === "lens") {
      lens = LensRenderer.create(lensCanvas);
    }
    const material = lensMaterial(variant);
    const probe = document.createElement("canvas");
    probe.width = 4;
    probe.height = 4;
    const probeContext = probe.getContext("2d", { willReadFrequently: true });
    const stats = new FrameStats();
    const changes = MARKETS.map((market) => market.change24h);

    let frame = 0;
    let running = false;
    let last = 0;
    let lastReadout = 0;
    let count = 0;
    let dirty = true;
    let veil = 0;

    const measureVeil = (shapes: readonly Shape[]) => {
      if (!probeContext) return;
      let strongest = 0;
      for (const shape of shapes) {
        const sampleHeight = shape.kind === "sheet" ? 120 : shape.height;
        const sx = Math.max(0, shape.x * pixelRatio);
        const sy = Math.max(0, shape.y * pixelRatio);
        const sw = Math.max(1, Math.min(shape.width, width - shape.x) * pixelRatio);
        const sh = Math.max(1, Math.min(sampleHeight, height - shape.y) * pixelRatio);
        probeContext.drawImage(sceneCanvas, sx, sy, sw, sh, 0, 0, 4, 4);
        const strength = adaptStrength(meanLuminance(probeContext.getImageData(0, 0, 4, 4).data));
        surfaceRefs.current.get(shape.id)?.style.setProperty("--glass-adapt", strength.toFixed(3));
        strongest = Math.max(strongest, strength);
      }
      veil = strongest;
    };

    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      const interval = last === 0 ? 0 : now - last;
      last = now;
      const start = performance.now();
      const dt = Math.min(interval, 100);

      if (!reduceMotion && dt > 0) {
        data.scroll += (dt * SCROLL_SPEED) / 1000;
        dirty = true;
      }
      const target = merged ? 1 : 0;
      if (data.merge !== target) {
        const next = reduceMotion ? target : data.merge + (target - data.merge) * (1 - Math.exp(-dt / 70));
        data.merge = Math.abs(next - target) < 0.002 ? target : next;
        dirty = true;
      }
      if (now - data.lastPrice >= PRICE_INTERVAL_MS) {
        data.lastPrice = now;
        data.rows = data.walk.next().map((priceTick, index) => {
          const row = data.rows[index];
          const change = changes[index];
          return {
            ticker: row?.ticker ?? priceTick.symbol,
            name: row?.name ?? "",
            price: Format.price(priceTick.price),
            change: change ? Format.signedPercent(change) : "",
            isGain: change ? !change.isNegative() : true,
          };
        });
        dirty = true;
      }

      if (dirty) {
        dirty = false;
        drawScene(context, {
          width,
          height,
          pixelRatio,
          rows: data.rows,
          scroll: data.scroll,
          ambient: ambientToken,
          stress,
          fontFamily: archivo.style.fontFamily,
        });
        const shapes = layoutSpecimen(specimen, width, height, data.merge);
        for (const shape of shapes) {
          const rest = restShapes.find((item) => item.id === shape.id);
          const element = surfaceRefs.current.get(shape.id);
          if (!rest || !element) continue;
          element.style.transform = `translate3d(${(shape.x - rest.x).toFixed(2)}px, 0, 0)`;
          element.style.opacity = String(shape.opacity);
        }
        if (lens) {
          lens.render({
            source: sceneCanvas,
            width,
            height,
            pixelRatio,
            shapes: shapes.filter((shape) => shape.opacity > 0),
            mergeDistance: 8 + 16 * data.merge,
            material,
          });
        }
        if (count % 6 === 0) measureVeil(shapes);
      }

      count += 1;
      if (interval > 0) stats.add(interval, performance.now() - start);
      if (now - lastReadout >= READOUT_INTERVAL_MS) {
        lastReadout = now;
        const summary = stats.summary();
        setReadout({
          p50: summary.p50,
          p95: summary.p95,
          fps: summary.fps,
          longFrames: summary.longFrameShare,
          work: summary.workP50,
          samples: summary.samples,
          veil,
          pixelRatio,
          canvas: `${sceneCanvas.width} × ${sceneCanvas.height}`,
        });
      }
    };

    const start = () => {
      if (running) return;
      if (active === "lens" && !lens) {
        frame = window.requestAnimationFrame(() => setLensFailure("WebGL2 could not start the lens shader here."));
        return;
      }
      running = true;
      last = 0;
      dirty = true;
      frame = window.requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      window.cancelAnimationFrame(frame);
    };

    let onScreen = true;
    const update = () => (onScreen && !pausedByParent && document.visibilityState === "visible" ? start() : stop());
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      update();
    });
    visibility.observe(stageElement);
    document.addEventListener("visibilitychange", update);
    update();

    return () => {
      stop();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", update);
      lens?.dispose();
    };
  }, [active, ambientToken, merged, pausedByParent, reduceMotion, restShapes, specimen, stage, stress, variant]);

  const filters = useMemo(() => {
    if (active !== "displacement") return [];
    return restShapes.map((shape) => {
      const pixels = displacementMap({ width: shape.width, height: shape.height, radius: shape.radius, bezel: 16 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(shape.width);
      canvas.height = Math.round(shape.height);
      canvas.getContext("2d")?.putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0);
      return { id: `lg-${shape.id}-${variant}`, shape, href: canvas.toDataURL("image/png") };
    });
  }, [active, restShapes, variant]);

  const rendererOptions = LADDER.map((id) => {
    const result = capabilities ? availability(id, capabilities) : { available: true as const };
    return {
      value: id,
      label: RENDERERS[id].name,
      disabled: !result.available,
      reason: result.available ? undefined : result.reason,
    };
  });
  const software = isSoftwareRenderer(environment?.gpu);
  const systemTransparency = environment?.systemReduceTransparency;

  return (
    <div className="grid w-full gap-32 lg:grid-cols-[minmax(0,402px)_minmax(0,560px)] lg:gap-48 lg:items-start">
      <figure className="m-0 flex flex-col gap-12">
        <div
          ref={stageRef}
          data-renderer={active}
          className="relative h-[600px] w-full overflow-hidden rounded-[var(--radius-xl)] bg-bg-canvas shadow-[inset_0_0_0_1px_var(--color-border-subtle)] lg:h-[680px]"
          aria-hidden="true"
        >
          <canvas ref={sceneCanvasRef} className="absolute inset-0 size-full" />
          <canvas ref={lensCanvasRef} className={`absolute inset-0 size-full ${active === "lens" ? "" : "invisible"}`} />
          {filters.length > 0 ? (
            <svg className="absolute size-0" width="0" height="0" focusable="false">
              <defs>
                {filters.map(({ id, shape, href }) => (
                  <filter
                    key={id}
                    id={id}
                    x="0"
                    y="0"
                    width={shape.width}
                    height={shape.height}
                    filterUnits="userSpaceOnUse"
                    primitiveUnits="userSpaceOnUse"
                    colorInterpolationFilters="sRGB"
                  >
                    <feGaussianBlur in="SourceGraphic" stdDeviation={cssBlur(variant) / 2} result="frost" />
                    <feImage href={href} x="0" y="0" width={shape.width} height={shape.height} preserveAspectRatio="none" result="map" />
                    <feDisplacementMap in="frost" in2="map" scale={REFRACTION_PX * 2} xChannelSelector="R" yChannelSelector="G" result="bent" />
                    <feColorMatrix in="bent" type="saturate" values="1.6" />
                  </filter>
                ))}
              </defs>
            </svg>
          ) : null}
          {restShapes.map((shape) => (
            <div
              key={shape.id}
              ref={(element) => {
                if (element) surfaceRefs.current.set(shape.id, element);
                else surfaceRefs.current.delete(shape.id);
              }}
              className="glass"
              data-renderer={active}
              data-variant={variant}
              style={{
                left: shape.x,
                top: shape.y,
                width: shape.width,
                height: shape.height,
                borderRadius: shape.radius,
                ...(active === "displacement" ? { ["--glass-filter" as string]: `url(#lg-${shape.id}-${variant})` } : {}),
              }}
            >
              <SurfaceContent shape={shape} />
            </div>
          ))}
        </div>
        <figcaption className="type-caption-default text-text-secondary">
          Material study. {RENDERERS[active].name} renderer ({RENDERERS[active].technique}) over scrolling price rows. Prices of{" "}
          {SAVED_DAY}, moved by a script.
        </figcaption>
        <p role="status" aria-live="polite" className="type-body-default text-text-warning">
          {note ?? ""}
        </p>
      </figure>

      <div className="flex min-w-0 flex-col gap-32">
        {showControls ? (
          <form className="flex flex-col gap-24" onSubmit={(event) => event.preventDefault()} aria-label="Material controls">
            <Segmented
              legend="Renderer"
              name="renderer"
              value={request === "auto" ? active : request}
              options={rendererOptions}
              onChange={(value) => setRequest(value)}
              hint={RENDERERS[active].summary}
            />
            <Segmented
              legend="Specimen"
              name="specimen"
              value={specimen}
              options={[
                { value: "controls", label: "Bar and button" },
                { value: "sheet", label: "Sheet edge" },
              ]}
              onChange={setSpecimen}
            />
            <Segmented
              legend="Variant"
              name="variant"
              value={variant}
              options={VARIANTS.map((value) => ({ value, label: VARIANT_NAMES[value] }))}
              onChange={setVariant}
            />
            <Segmented
              legend="Ambient"
              name="ambient"
              value={ambientToken}
              options={[
                { value: "neutral", label: "Neutral" },
                { value: "caution", label: "Caution" },
                { value: "danger", label: "Danger" },
              ]}
              onChange={setAmbient}
            />
            <div className="flex flex-col gap-8">
              <Toggle
                label="Reduce Transparency"
                checked={reduceTransparency}
                onChange={setTransparencyChoice}
                hint={
                  systemTransparency === undefined
                    ? "This browser does not report the system setting. Use this switch."
                    : `System setting: ${systemTransparency ? "on" : "off"}.`
                }
              />
              <Toggle
                label="Reduce Motion"
                checked={reduceMotion}
                onChange={setMotionChoice}
                hint="Stops the scrolling and snaps the merge. Prices still update."
              />
              <Toggle
                label="Bright content"
                checked={stress}
                onChange={setStress}
                hint="Adds light blocks to the rows to test legibility."
              />
              <Toggle
                label="Merge the button into the bar"
                checked={merged}
                onChange={setMerged}
                disabled={specimen !== "controls"}
                hint="Shapes closer than the merge distance flow into one. Only the lens draws the bridge."
              />
            </div>
          </form>
        ) : null}

        <section aria-labelledby="readout-title" className="flex flex-col gap-12">
          <h2 id="readout-title" className="type-title-section text-text-secondary">
            Live readout
          </h2>
          <dl
            className="type-numeric-small grid grid-cols-[auto_1fr] gap-x-16 gap-y-8"
            data-testid="readout"
            data-renderer={active}
            data-p50={readout?.p50.toFixed(2)}
            data-p95={readout?.p95.toFixed(2)}
            data-work={readout?.work.toFixed(2)}
            data-samples={readout?.samples}
            data-gpu={environment?.gpu ?? ""}
          >
            <dt className="text-text-secondary">Renderer</dt>
            <dd>{RENDERERS[active].name}</dd>
            <dt className="text-text-secondary">Frame time</dt>
            <dd>{readout ? `${readout.p50.toFixed(1)} ms median, ${readout.p95.toFixed(1)} ms p95` : "Measuring"}</dd>
            <dt className="text-text-secondary">Rate</dt>
            <dd>{readout ? `${readout.fps.toFixed(0)} fps, ${(readout.longFrames * 100).toFixed(0)}% long frames` : "Measuring"}</dd>
            <dt className="text-text-secondary">Lab work</dt>
            <dd>{readout ? `${readout.work.toFixed(2)} ms per frame on the main thread` : "Measuring"}</dd>
            <dt className="text-text-secondary">Legibility veil</dt>
            <dd>{readout ? `${Math.round(readout.veil * 100)}%` : "Measuring"}</dd>
            <dt className="text-text-secondary">Backdrop</dt>
            <dd>{readout ? `${readout.canvas} px at ${readout.pixelRatio}x` : "Measuring"}</dd>
            <dt className="text-text-secondary">GPU</dt>
            <dd className="break-words">{environment?.gpu ?? "Not reported"}</dd>
          </dl>
          {software ? (
            <p className="type-caption-default text-text-warning">
              This browser draws WebGL in software. Frame times here say nothing about a phone.
            </p>
          ) : null}
          <p className="type-caption-default text-text-secondary">
            Measured now, on this device, for the whole page. GPU time is not visible to the page.
          </p>
        </section>
      </div>
    </div>
  );
}

function SurfaceContent({ shape }: { readonly shape: Shape }) {
  if (shape.kind === "capsule") {
    return (
      <div className="glass-content type-label-chip flex h-full items-center justify-around px-12">
        <span className="text-text-primary">Active</span>
        <span className="text-text-secondary">Label</span>
        <span className="text-text-secondary">Label</span>
        <span className="text-text-secondary">Label</span>
      </div>
    );
  }
  if (shape.kind === "circle") {
    return (
      <div className="glass-content flex h-full items-center justify-center">
        <span className="relative block size-20">
          <span className="absolute top-9 left-0 h-2 w-20 rounded-full bg-icon-primary" />
          <span className="absolute top-0 left-9 h-20 w-2 rounded-full bg-icon-primary" />
        </span>
      </div>
    );
  }
  return (
    <div className="glass-content flex flex-col items-center gap-16 px-24 pt-8">
      <span className="block h-5 w-36 rounded-full bg-text-muted" />
      <div className="flex w-full flex-col gap-4">
        <span className="type-title-sheet text-text-primary">Sheet title</span>
        <span className="type-body-default text-text-secondary">Secondary text sits on the sheet edge.</span>
      </div>
    </div>
  );
}
