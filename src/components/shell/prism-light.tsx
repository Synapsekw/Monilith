"use client";

import { useEffect, useRef } from "react";

/** A single, non-interactive reflection behind the header. Keep the moving
 * property local to the light, so no board cells need to recompute styles. */
export function PrismLight() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const light = ref.current;
    const frame = light?.parentElement;
    if (!light || !frame) return;

    const motion = window.matchMedia(
      "(pointer: fine) and (hover: hover) and (prefers-reduced-motion: no-preference)",
    );
    const reset = () => light.style.removeProperty("--prism-x");
    const follow = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      light.style.setProperty("--prism-x", `${e.clientX}px`);
    };
    const sync = () => {
      if (motion.matches) frame.addEventListener("pointermove", follow);
      else {
        frame.removeEventListener("pointermove", follow);
        reset();
      }
    };
    sync();
    frame.addEventListener("pointerleave", reset);
    motion.addEventListener("change", sync);
    return () => {
      frame.removeEventListener("pointermove", follow);
      frame.removeEventListener("pointerleave", reset);
      motion.removeEventListener("change", sync);
    };
  }, []);

  return <div aria-hidden="true" ref={ref} className="prism-light" />;
}
