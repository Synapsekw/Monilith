import { cn } from "@/lib/utils";
import {
  hours,
  signedHours,
  signedPct,
  utilizationPct,
  variancePct,
  varianceSecs,
} from "@/lib/workload/rollup";
import type { WorkloadMember, WorkloadMetric } from "@/lib/workload/types";

function initials(member: WorkloadMember | null): string {
  if (!member) return "—";
  const source = member.fullName ?? member.email ?? "";
  const parts = source.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function displayName(member: WorkloadMember | null): string {
  if (!member) return "Unassigned";
  return member.fullName ?? member.email ?? "Unnamed member";
}

/**
 * Sticky-left member identity for a workload row: avatar initials, name, and the
 * row's total effort across the visible window. When the `variance` metric is
 * active the metadata line shows the row's total planned-vs-actual delta (signed
 * hours + pct) instead of effort / capacity. The synthetic Unassigned row
 * (member === null) is visually distinct.
 */
export function MemberRowHeader({
  member,
  totalEffortSecs,
  totalCapacitySecs,
  totalActualSecs = 0,
  metric = "planned",
  trailing,
}: {
  member: WorkloadMember | null;
  totalEffortSecs: number;
  totalCapacitySecs: number;
  totalActualSecs?: number;
  metric?: WorkloadMetric;
  trailing?: React.ReactNode;
}) {
  const isUnassigned = member === null;
  const showVariance = metric === "variance" && !isUnassigned;
  return (
    <div className="flex items-center gap-1 @xl/schedule:gap-2.5">
      <div
        className={cn(
          "text-2xs hidden size-7 shrink-0 items-center justify-center rounded-full font-medium @xl/schedule:flex",
          isUnassigned
            ? "border-border text-muted-foreground border border-dashed"
            : "bg-surface-muted text-foreground",
        )}
        aria-hidden
      >
        {initials(member)}
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm font-medium wrap-anywhere",
            isUnassigned && "text-muted-foreground",
          )}
        >
          {displayName(member)}
        </p>
        <p className="text-muted-foreground text-2xs wrap-anywhere tabular-nums">
          {showVariance ? (
            <>
              {signedHours(varianceSecs(totalActualSecs, totalEffortSecs))}
              {" · "}
              {signedPct(variancePct(totalActualSecs, totalEffortSecs))}
            </>
          ) : (
            <>
              {hours(totalEffortSecs)}
              {!isUnassigned && totalCapacitySecs > 0 ? (
                <>
                  {` / ${hours(totalCapacitySecs)}`}
                  {` · ${utilizationPct(totalEffortSecs, totalCapacitySecs)}%`}
                </>
              ) : (
                ""
              )}
            </>
          )}
        </p>
      </div>
      {trailing}
    </div>
  );
}
