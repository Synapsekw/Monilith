import { useSyncExternalStore } from "react";

/**
 * A `useSearchParams` for component tests that follows `window.history`, the way
 * Next.js syncs History API writes. Use it inside a `next/navigation` mock:
 *
 *   vi.mock("next/navigation", async () => ({
 *     useSearchParams: (await import("@/test/url-search-params")).useUrlSearchParams,
 *   }));
 */
const listeners = new Set<() => void>();
for (const method of ["pushState", "replaceState"] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (...args) => {
    original(...args);
    listeners.forEach((l) => l());
  };
}

export function useUrlSearchParams(): URLSearchParams {
  const search = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => window.location.search,
  );
  return new URLSearchParams(search);
}
