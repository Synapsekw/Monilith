import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A toggle filter with an optional colour dot and count. */
export function FilterChip({
  pressed,
  onClick,
  dot,
  count,
  countClassName,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  /** Background utility for the dot, e.g. `bg-status-red`. */
  dot?: string;
  count?: number;
  countClassName?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "focus-visible:ring-ring flex shrink-0 items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11 pointer-coarse:px-3",
        pressed
          ? "border-border-bright bg-surface-muted text-foreground"
          : "text-muted-foreground hover:border-border-hover hover:text-foreground",
      )}
    >
      {dot ? (
        <span aria-hidden className={cn("size-2 rounded-full", dot)} />
      ) : null}
      {children}
      {count === undefined ? null : (
        <span className={cn("font-mono tabular-nums", countClassName)}>
          {count.toLocaleString("en-US")}
        </span>
      )}
    </button>
  );
}
