import { StatusPill } from "@/components/ui/status-pill";
import { PLAN_HEALTH } from "@/components/planning/health";
import type { GoalStatus } from "@/lib/goals/types";

/** The hand-set status, which is authoritative. Callers say separately, in
 *  words, when pace disagrees with it. */
export function GoalStatusPill({ status }: { status: GoalStatus }) {
  const { label, color } = PLAN_HEALTH[status];
  return (
    <StatusPill color={color} variant="soft">
      {label}
    </StatusPill>
  );
}
