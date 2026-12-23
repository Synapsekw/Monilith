"use client";

import { useState } from "react";
import { PLAN_HEALTH } from "@/components/planning/health";
import { PaceBar } from "@/components/planning/PaceBar";
import { Button } from "@/components/ui/button";
import {
  elapsedFraction,
  formatDay,
  paceText,
  percent,
} from "@/lib/planning/pace";
import { statusDisagrees } from "@/lib/goals/view";
import type { GoalNode, GoalStatus } from "@/lib/goals/types";
import { GoalStatusPill } from "./GoalStatusPill";

const word = (s: GoalStatus) => PLAN_HEALTH[s].label.toLowerCase();

/**
 * Where the goal stands, and the one-click answer when its hand-set status and
 * its pace disagree. Undo sits here rather than in a toast: the panel is modal,
 * so a toast behind it could not be reached by keyboard.
 */
export function GoalPaceBlock({
  goal,
  today,
  canEdit,
  onStatus,
}: {
  goal: GoalNode;
  today: string;
  canEdit: boolean;
  /** Resolves to whether the change was saved. */
  onStatus: (status: GoalStatus) => Promise<boolean>;
}) {
  const [changed, setChanged] = useState<{
    from: GoalStatus;
    to: GoalStatus;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const { progress, startDate, dueDate, autoHealth, status } = goal;
  const elapsed = elapsedFraction(startDate, dueDate, today);

  async function change(to: GoalStatus, undoTo: GoalStatus | null) {
    setPending(true);
    const saved = await onStatus(to);
    setPending(false);
    if (saved) setChanged(undoTo ? { from: undoTo, to } : null);
  }

  return (
    <div className="bg-surface rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-heading text-3xl font-semibold tracking-tight tabular-nums">
          {progress === null ? "No progress" : percent(progress)}
        </span>
        <GoalStatusPill status={status} />
      </div>
      <PaceBar
        size="lg"
        className="mt-2"
        progress={progress}
        start={startDate}
        end={dueDate}
        today={today}
      />
      <p className="mt-1.5 text-sm">
        {paceText({ progress, start: startDate, end: dueDate, today })}
      </p>
      <p className="text-muted-foreground text-xs">
        {elapsed === null || !startDate || !dueDate
          ? "Add a start and due date to see whether this is on pace."
          : `${Math.round(elapsed * 100)}% of the time from ${formatDay(startDate, today)} to ${formatDay(dueDate, today)} is used.`}
      </p>
      {statusDisagrees(goal) && autoHealth ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p className="text-xs">
            Status is set to {word(status)}, but pace says {word(autoHealth)}.
          </p>
          {canEdit ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => change(autoHealth, status)}
            >
              Change to {word(autoHealth)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {/* Kept only while it is still true: another edit makes it stale. */}
      {changed && changed.to === status ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p role="status" className="text-xs">
            Status changed to {word(changed.to)}.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => change(changed.from, null)}
          >
            Undo
          </Button>
        </div>
      ) : null}
    </div>
  );
}
