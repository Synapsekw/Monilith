import * as React from "react";

import { cn } from "@/lib/utils";

const DENSITY = {
  default:
    "h-8 rounded-lg px-2.5 text-sm focus-visible:ring-3 pointer-coarse:h-11 pointer-coarse:px-3",
  sm: "h-7 rounded-md px-2 text-xs focus-visible:ring-2 pointer-coarse:h-11",
} as const;

/**
 * The app's one dropdown for choosing a value: a native `<select>` with the
 * app's own look, in both the closed control and the open list.
 *
 * It stays native on purpose. Labels, keyboard, form submission, type-ahead and
 * the phone's own picker all keep working. The open list is styled through
 * `appearance: base-select` (see `[data-slot="select"]` in globals.css); a
 * browser without it shows its own list under the same closed control.
 */
export function Select({
  className,
  density = "default",
  ...props
}: React.ComponentProps<"select"> & { density?: keyof typeof DENSITY }) {
  return (
    <select
      data-slot="select"
      className={cn(
        "border-input bg-surface text-foreground hover:border-border-hover focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive max-w-full min-w-0 border transition-colors outline-none disabled:pointer-events-none disabled:opacity-50",
        DENSITY[density],
        className,
      )}
      {...props}
    />
  );
}
