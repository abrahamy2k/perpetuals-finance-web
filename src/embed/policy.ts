/**
 * Who may frame the web demo. Sources, checked on 15 Dec 2026:
 * - abrahamux.com is the portfolio site the case page lives on.
 * - Webflow serves staging sites on `*.webflow.io` and the Designer's preview and
 *   comment mode on `{shortName}.canvas.webflow.com`
 *   (developers.webflow.com/data/docs/custom-code-preview-mode).
 */
export const FRAME_ANCESTORS: readonly string[] = [
  "https://abrahamux.com",
  "https://www.abrahamux.com",
  "https://*.webflow.io",
  "https://*.canvas.webflow.com",
];

/** The `Content-Security-Policy` value served on every route. */
export function contentSecurityPolicy(ancestors: readonly string[] = FRAME_ANCESTORS): string {
  return `frame-ancestors 'self' ${ancestors.join(" ")}`;
}

/**
 * True when an origin may receive messages from the embedded demo. Matches the same
 * list as `frame-ancestors`, where `*.` stands for one or more subdomain labels.
 */
export function isAllowedParentOrigin(origin: string, ancestors: readonly string[] = FRAME_ANCESTORS): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.port !== "" || parsed.origin !== origin) return false;
  return ancestors.some((pattern) => {
    const url = new URL(pattern.replace("*.", "wildcard."));
    if (!pattern.includes("*.")) return url.hostname === parsed.hostname;
    const suffix = url.hostname.slice("wildcard".length);
    const label = parsed.hostname.slice(0, -suffix.length);
    return parsed.hostname.endsWith(suffix) && /^[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(label);
  });
}

/** Message the demo posts to its parent whenever its height changes. */
export interface ResizeMessage {
  readonly source: "perpetuals-web";
  readonly type: "resize";
  readonly version: 1;
  /** Document height in CSS pixels. */
  readonly height: number;
  /** Route inside the demo, for example `/lab/glass`. */
  readonly path: string;
}

export function resizeMessage(height: number, path: string): ResizeMessage {
  return { source: "perpetuals-web", type: "resize", version: 1, height: Math.ceil(height), path };
}

/** Query parameters that control how a route renders inside a frame. */
export interface EmbedOptions {
  /** Hides the site header and footer. */
  readonly embed: boolean;
  /** Shows the lab's control panel. Ignored outside the lab. */
  readonly controls: boolean;
}

export function embedOptions(params: { get(name: string): string | null }): EmbedOptions {
  const embed = params.get("embed") === "1";
  return { embed, controls: params.get("controls") !== "0" };
}
