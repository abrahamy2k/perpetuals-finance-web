import type { Environment } from "./detect";
import { detectEnvironment } from "./detect";

/**
 * Browser capabilities and accessibility settings as an external store, so React
 * reads them with `useSyncExternalStore`: nothing on the server, the real values
 * on the client, and fresh values when the person changes a system setting.
 */
let cached: Environment | undefined;

const QUERIES = ["(prefers-reduced-motion: reduce)", "(prefers-reduced-transparency: reduce)"];

export function subscribeEnvironment(onChange: () => void): () => void {
  const lists = QUERIES.map((query) => window.matchMedia(query));
  const handle = () => {
    cached = undefined;
    onChange();
  };
  for (const list of lists) list.addEventListener("change", handle);
  return () => {
    for (const list of lists) list.removeEventListener("change", handle);
  };
}

export function getEnvironment(): Environment {
  cached ??= detectEnvironment();
  return cached;
}

export function getServerEnvironment(): Environment | undefined {
  return undefined;
}
