import type { Capabilities } from "./renderers";
import { isChromium } from "./renderers";

export interface Environment {
  readonly capabilities: Capabilities;
  /** GPU string the browser reports for WebGL, when it exposes one. */
  readonly gpu: string | undefined;
  /** `undefined` when the browser does not report the setting at all. */
  readonly systemReduceTransparency: boolean | undefined;
  readonly systemReduceMotion: boolean;
}

interface NavigatorWithHints extends Navigator {
  readonly userAgentData?: { readonly brands?: readonly { readonly brand: string }[] };
}

/** Browser only. Probes once; the WebGL probe context is released straight away. */
export function detectEnvironment(): Environment {
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2");
  let gpu: string | undefined;
  if (gl) {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name: unknown = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gpu = typeof name === "string" ? name : undefined;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  const backdropFilter =
    typeof CSS !== "undefined" &&
    (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)"));
  const hints = (navigator as NavigatorWithHints).userAgentData;

  return {
    capabilities: {
      webgl2: gl !== null,
      backdropFilter,
      svgBackdropFilter: backdropFilter && isChromium(hints?.brands, navigator.userAgent),
    },
    gpu,
    systemReduceTransparency: mediaPreference("(prefers-reduced-transparency: reduce)"),
    systemReduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

/** Reads a media feature, or `undefined` when the browser does not recognise it. */
export function mediaPreference(query: string): boolean | undefined {
  const list = window.matchMedia(query);
  if (list.media === "not all") return undefined;
  return list.matches;
}

/** GPU strings that mean the page is drawn on the CPU, where timings say little about a phone. */
export function isSoftwareRenderer(gpu: string | undefined): boolean {
  return gpu !== undefined && /swiftshader|llvmpipe|software|basic render/i.test(gpu);
}
