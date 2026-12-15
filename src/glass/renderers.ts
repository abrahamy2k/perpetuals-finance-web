/**
 * The renderer ladder for the Liquid Glass material, best first. Each rung is a
 * complete material on its own; a surface that cannot use a rung drops to the next.
 */
export type RendererId = "lens" | "displacement" | "frost" | "solid";

export const LADDER: readonly RendererId[] = ["lens", "displacement", "frost", "solid"];

export interface RendererInfo {
  readonly id: RendererId;
  readonly name: string;
  readonly technique: string;
  readonly summary: string;
}

export const RENDERERS: Record<RendererId, RendererInfo> = {
  lens: {
    id: "lens",
    name: "Lens",
    technique: "WebGL2 shader",
    summary: "Refraction from a signed distance field, chromatic edge, specular rim, adaptive tint, liquid merge.",
  },
  displacement: {
    id: "displacement",
    name: "Displacement",
    technique: "SVG filter in backdrop-filter",
    summary: "Edge refraction of live content from a displacement map. Chromium only.",
  },
  frost: {
    id: "frost",
    name: "Frost",
    technique: "CSS backdrop-filter",
    summary: "Blur and saturation with a drawn specular rim. No refraction.",
  },
  solid: {
    id: "solid",
    name: "Solid",
    technique: "Opaque surface",
    summary: "No transparency. Used for Reduce Transparency and as the last fallback.",
  },
};

export interface Capabilities {
  /** WebGL2 context with float textures not required, only basic sampling and mipmaps. */
  readonly webgl2: boolean;
  /** `backdrop-filter` with a CSS filter function, prefixed or not. */
  readonly backdropFilter: boolean;
  /**
   * Engine renders SVG filters referenced from `backdrop-filter`. Only Chromium does;
   * WebKit and Gecko accept the declaration and draw nothing, so this is an engine check.
   */
  readonly svgBackdropFilter: boolean;
}

export type Availability = { readonly available: true } | { readonly available: false; readonly reason: string };

export function availability(id: RendererId, caps: Capabilities): Availability {
  switch (id) {
    case "lens":
      return caps.webgl2 ? { available: true } : { available: false, reason: "WebGL2 is not available here." };
    case "displacement":
      if (!caps.backdropFilter) return { available: false, reason: "backdrop-filter is not supported here." };
      return caps.svgBackdropFilter
        ? { available: true }
        : { available: false, reason: "Only Chromium draws SVG filters inside backdrop-filter." };
    case "frost":
      return caps.backdropFilter ? { available: true } : { available: false, reason: "backdrop-filter is not supported here." };
    case "solid":
      return { available: true };
  }
}

export interface Resolution {
  readonly renderer: RendererId;
  /** Why the renderer differs from the request, when it does. */
  readonly note?: string | undefined;
}

/**
 * Picks the renderer for a request. `auto` takes the best available rung.
 * Reduce Transparency always wins and gives the solid surface.
 */
export function resolveRenderer(request: RendererId | "auto", caps: Capabilities, reduceTransparency: boolean): Resolution {
  if (reduceTransparency) {
    return request === "solid" || request === "auto"
      ? { renderer: "solid" }
      : { renderer: "solid", note: "Reduce Transparency is on, so every surface is solid." };
  }
  const start = request === "auto" ? 0 : LADDER.indexOf(request);
  for (let index = start; index < LADDER.length; index += 1) {
    const id = LADDER[index];
    if (id === undefined) break;
    const result = availability(id, caps);
    if (result.available) {
      if (request === "auto" || id === request) return { renderer: id };
      const refused = availability(request, caps);
      const reason = refused.available ? "" : ` ${refused.reason}`;
      return { renderer: id, note: `${RENDERERS[request].name} is not available.${reason} Showing ${RENDERERS[id].name}.` };
    }
  }
  return { renderer: "solid" };
}

/** True for Chromium based engines, from User-Agent Client Hints when present. */
export function isChromium(brands: readonly { readonly brand: string }[] | undefined, userAgent: string): boolean {
  if (brands && brands.length > 0) return brands.some((entry) => entry.brand === "Chromium");
  return /\b(Chrome|Chromium)\/\d+/.test(userAgent);
}
