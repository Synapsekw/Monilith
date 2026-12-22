import { cn } from "@/lib/utils";
import { elapsedFraction, wholePercent } from "@/lib/planning/pace";

/**
 * Progress with a notch where the calendar says it should be today: the one
 * visual Goals and Portfolios share. The notch is absent when the dates cannot
 * place it, and once the work is complete.
 */
export function PaceBar({
  progress,
  start,
  end,
  today,
  size = "sm",
  className,
}: {
  progress: number | null;
  start: string | null;
  end: string | null;
  today: string;
  size?: "sm" | "lg";
  className?: string;
}) {
  const elapsed = elapsedFraction(start, end, today);
  const pct = progress === null ? null : wholePercent(progress);
  const showNotch = elapsed !== null && !(progress !== null && progress >= 1);
  const label = [
    pct === null ? "No progress recorded" : `${pct}% done`,
    elapsed === null ? null : `${Math.round(elapsed * 100)}% of the time used`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "relative w-full",
        size === "lg" ? "h-6" : "h-3.5",
        className,
      )}
    >
      <div
        className={cn(
          "bg-surface-muted absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full",
          size === "lg" ? "h-2.5" : "h-1.5",
        )}
      >
        {pct ? (
          // `bg-primary` backs the gradient: prism cards replace background
          // images inside a muted track, which would leave the fill grey.
          <div
            data-testid="pace-fill"
            className="bg-primary bg-brand-gradient ease-keystone h-full rounded-full transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        ) : null}
      </div>
      {showNotch ? (
        <div
          data-testid="pace-notch"
          className="bg-foreground absolute inset-y-0 w-0.5 rounded-full"
          style={{ left: `calc(${(elapsed * 100).toFixed(1)}% - 1px)` }}
        />
      ) : null}
    </div>
  );
}

/** Explains the notch once per page. */
export function PaceLegend({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "text-muted-foreground inline-flex items-center gap-2 text-xs",
        className,
      )}
    >
      <span aria-hidden className="bg-foreground h-3.5 w-0.5 rounded-full" />
      Where progress should be today
    </span>
  );
}
