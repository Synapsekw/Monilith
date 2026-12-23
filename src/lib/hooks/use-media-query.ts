"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Live result of a media query. `false` on the server and through hydration,
 * so the first client render always agrees with the server's desktop markup.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", callback);
      return () => mql.removeEventListener("change", callback);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () =>
      typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia(query).matches
        : false,
    () => false,
  );
}

/** `true` below Tailwind's `sm` breakpoint. Prefer `max-sm:` classes; use this
 *  only where a width has to be a number in script. */
export function usePhoneWidth(): boolean {
  return useMediaQuery("(max-width: 639px)");
}
