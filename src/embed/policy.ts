/**
 * Who may frame the web demo. Sources, checked on 15 Dec 2026:
 * - abrahamux.com is the portfolio site the case page lives on.
 * - Webflow serves staging sites on `*.webflow.io` and the Designer's preview and
 *   comment mode on `{shortName}.canvas.webflow.com`
 *   (developers.webflow.com/data/docs/custom-code-preview-mode).
 * - That canvas is itself framed by the Designer, on `webflow.com` or
 *   `{shortName}.design.webflow.com`. A browser checks every ancestor, so the Designer
 *   has to be listed too or the demo is refused inside a page being previewed there.
 */
export const FRAME_ANCESTORS: readonly string[] = [
  "https://abrahamux.com",
  "https://www.abrahamux.com",
  "https://*.webflow.io",
  "https://*.canvas.webflow.com",
  "https://webflow.com",
  "https://*.design.webflow.com",
];

/** Where the demo reads live prices: the venue's public data, over one address for requests and one for its socket. */
export const PRICE_SOURCES: readonly string[] = ["https://api.hyperliquid.xyz", "wss://api.hyperliquid.xyz"];

/** The `Content-Security-Policy` value served on every route: who may frame the site, and where it may connect. */
export function contentSecurityPolicy(ancestors: readonly string[] = FRAME_ANCESTORS): string {
  return `frame-ancestors 'self' ${ancestors.join(" ")}; connect-src 'self' ${PRICE_SOURCES.join(" ")}`;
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

export const MESSAGE_SOURCE = "perpetuals-web";
export const MESSAGE_VERSION = 1;

/** Messages the demo posts to its parent. Every message carries the source and the version. */
export type ChildMessage =
  /** The document height changed, in CSS pixels. */
  | { readonly type: "pf:height"; readonly height: number; readonly path: string }
  /** The material is running; `renderer` is the rung in use: lens, displacement, frost or solid. */
  | { readonly type: "pf:ready"; readonly renderer: string; readonly path: string }
  | { readonly type: "pf:error"; readonly message: string; readonly path: string };

export type Envelope<T> = T & { readonly source: typeof MESSAGE_SOURCE; readonly version: typeof MESSAGE_VERSION };

/** Messages the parent may send. Anything else, or anything from another origin, is ignored. */
export type ParentMessage =
  | { readonly type: "pf:pause" }
  | { readonly type: "pf:resume" }
  | { readonly type: "pf:glass"; readonly value: "regular" | "clear" | "solid" };

export function envelope<T extends ChildMessage>(message: T): Envelope<T> {
  return { source: MESSAGE_SOURCE, version: MESSAGE_VERSION, ...message };
}

export function heightMessage(height: number, path: string): Envelope<ChildMessage> {
  return envelope({ type: "pf:height", height: Math.ceil(height), path });
}

/** Reads a message from the parent, or `undefined` when it is not one of ours. */
export function parseParentMessage(data: unknown): ParentMessage | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const record = data as Record<string, unknown>;
  if (record.type === "pf:pause" || record.type === "pf:resume") return { type: record.type };
  if (record.type === "pf:glass" && (record.value === "regular" || record.value === "clear" || record.value === "solid")) {
    return { type: "pf:glass", value: record.value };
  }
  return undefined;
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
