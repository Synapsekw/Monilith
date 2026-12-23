"use client";

import { useEffect } from "react";

/** The software keyboard shrinks the visual viewport without necessarily
 * changing dvh. Update the portal bounds once for all overlays, without
 * rerendering the app or interfering with the user's zoom. */
export function useTouchViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !window.matchMedia?.("(any-pointer: coarse)").matches) return;

    const { style } = document.documentElement;
    function reset() {
      style.removeProperty("--visible-height");
      style.removeProperty("--visible-top");
    }
    const sync = () => {
      if (viewport.scale !== 1 || viewport.height <= 0) return reset();
      style.setProperty("--visible-height", `${viewport.height}px`);
      style.setProperty("--visible-top", `${viewport.offsetTop}px`);
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      reset();
    };
  }, []);
}
