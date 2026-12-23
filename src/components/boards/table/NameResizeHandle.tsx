"use client";

import { useEffect, useRef } from "react";
import { ChevronsLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clampDragWidth, NAME_COL_MAX } from "@/lib/boards/name-column-width";
import { useRafThrottle } from "@/lib/hooks/use-raf-callback";

type ResizeProps = {
  width: number;
  onResize: (w: number) => void;
  onResizeEnd: (w: number) => void;
  onResizeCancel?: () => void;
  onAutoFit?: () => void;
  min?: number;
  max?: number;
  label?: string;
};

/** The frozen name rail has no column menu, so expose a separate fit button. */
export function NameResizeHandle({
  autoFitLabel = "Auto-fit Name column",
  ...props
}: ResizeProps & { onAutoFit: () => void; autoFitLabel?: string }) {
  return (
    <>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={autoFitLabel}
        title={autoFitLabel}
        onClick={() => props.onAutoFit()}
        className="absolute right-6 hidden pointer-coarse:inline-flex"
      >
        <ChevronsLeftRight aria-hidden />
      </Button>
      <ColumnResizeHandle {...props} />
    </>
  );
}

/** Only the initiating pointer may commit. Discard pending animation frames
 * before releasing the preview so a stale frame never re-pins the column. */
export function ColumnResizeHandle({
  width,
  onResize,
  onResizeEnd,
  onResizeCancel,
  onAutoFit,
  min = 80,
  max = NAME_COL_MAX,
  label = "Resize Name column (double-click to auto-fit)",
}: ResizeProps) {
  const [preview, cancelPreview] = useRafThrottle(onResize);
  const active = useRef<(() => void) | null>(null);
  useEffect(() => () => active.current?.(), []);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (active.current || e.button !== 0 || (e.pointerType && !e.isPrimary))
      return;
    e.preventDefault();
    const handle = e.currentTarget;
    const pointerId = e.pointerId ?? 0;
    const startX = e.clientX;
    let last: number | null = null;

    function move(event: PointerEvent) {
      if ((event.pointerId ?? 0) !== pointerId) return;
      const delta = event.clientX - startX;
      if (last === null && Math.abs(delta) < 3) return;
      last = clampDragWidth(width + delta, min, max);
      preview(last);
    }
    function cleanup() {
      active.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", abort);
      handle.removeEventListener("lostpointercapture", cancel);
      if (handle.hasPointerCapture(pointerId))
        handle.releasePointerCapture(pointerId);
      cancelPreview();
    }
    function abort() {
      cleanup();
      if (last !== null) onResizeCancel?.();
    }
    function cancel(event: PointerEvent) {
      if ((event.pointerId ?? 0) === pointerId) abort();
    }
    function up(event: PointerEvent) {
      if ((event.pointerId ?? 0) !== pointerId) return;
      cleanup();
      // A tap or either press of a double-click must never pin a width.
      if (last === null) return;
      onResize(last);
      onResizeEnd(last);
    }

    active.current = abort;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", abort);
    handle.addEventListener("lostpointercapture", cancel);
    if (e.isTrusted) handle.setPointerCapture(pointerId);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      onPointerDown={onPointerDown}
      onDoubleClick={onAutoFit}
      title="Drag to resize. Double-click to fit the content."
      className="hover:before:bg-primary/40 pointer-coarse:before:bg-border-bright absolute top-0 right-0 z-10 h-full w-1 cursor-col-resize touch-none before:absolute before:inset-y-0 before:right-0 before:w-1 before:bg-transparent pointer-coarse:-right-5 pointer-coarse:w-11 pointer-coarse:before:inset-y-3 pointer-coarse:before:right-5 pointer-coarse:before:rounded-full"
    />
  );
}
