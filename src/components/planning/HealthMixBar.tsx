import { cn } from "@/lib/utils";
import { PLAN_HEALTH, PLAN_HEALTH_ORDER, type PlanHealth } from "./health";

/**
 * How many are done, on track, at risk and off track, as one track. With
 * `legend` the same counts are also written out, so colour is never the only
 * way to read it.
 */
export function HealthMixBar({
  mix,
  legend = false,
  className,
}: {
  mix: Record<PlanHealth, number>;
  legend?: boolean;
  className?: string;
}) {
  const total = PLAN_HEALTH_ORDER.reduce((n, k) => n + mix[k], 0);
  const words = PLAN_HEALTH_ORDER.map(
    (k) => `${mix[k]} ${PLAN_HEALTH[k].label.toLowerCase()}`,
  );
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        role="img"
        aria-label={words.join(", ")}
        title={words.join(", ")}
        className="bg-surface-muted flex h-1.5 w-full gap-px overflow-hidden rounded-sm"
      >
        {PLAN_HEALTH_ORDER.filter((k) => mix[k] > 0).map((k) => (
          <div
            key={k}
            data-testid={`mix-${k}`}
            className={cn("h-full", PLAN_HEALTH[k].bg)}
            style={{ width: `${(mix[k] / total) * 100}%` }}
          />
        ))}
      </div>
      {legend ? (
        <HealthLegend
          keys={PLAN_HEALTH_ORDER.filter((k) => mix[k] > 0)}
          counts={mix}
        />
      ) : null}
    </div>
  );
}

export function HealthLegend({
  keys = PLAN_HEALTH_ORDER,
  counts,
}: {
  keys?: readonly PlanHealth[];
  counts?: Record<PlanHealth, number>;
}) {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {keys.map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn("size-2 rounded-sm", PLAN_HEALTH[k].bg)}
          />
          {counts
            ? `${counts[k]} ${PLAN_HEALTH[k].label.toLowerCase()}`
            : PLAN_HEALTH[k].label}
        </li>
      ))}
    </ul>
  );
}
