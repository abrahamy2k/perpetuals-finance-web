import type { ChildMessage, ParentMessage } from "./policy";
import { envelope, isAllowedParentOrigin, parseParentMessage } from "./policy";

/**
 * The link between the embedded demo and the case page. It exists only when the
 * demo is framed by an allowed origin; otherwise every call does nothing.
 */

/** The parent page's origin, from `ancestorOrigins` where supported, else the referrer. */
function parentOrigin(): string | undefined {
  const ancestors = window.location.ancestorOrigins;
  if (ancestors && ancestors.length > 0) return ancestors[0];
  if (!document.referrer) return undefined;
  try {
    return new URL(document.referrer).origin;
  } catch {
    return undefined;
  }
}

/** The allowed parent origin, or `undefined` when not framed or framed elsewhere. */
export function allowedParent(): string | undefined {
  if (typeof window === "undefined" || window.parent === window) return undefined;
  const origin = parentOrigin();
  return origin && isAllowedParentOrigin(origin) ? origin : undefined;
}

export function postToParent(message: ChildMessage): void {
  const origin = allowedParent();
  if (origin) window.parent.postMessage(envelope(message), origin);
}

/** Calls `handler` for contract messages from the allowed parent. Returns the unsubscribe. */
export function subscribeToParent(handler: (message: ParentMessage) => void): () => void {
  const origin = allowedParent();
  if (!origin) return () => undefined;
  const listener = (event: MessageEvent) => {
    if (event.origin !== origin || event.source !== window.parent) return;
    const message = parseParentMessage(event.data);
    if (message) handler(message);
  };
  window.addEventListener("message", listener);
  return () => window.removeEventListener("message", listener);
}
