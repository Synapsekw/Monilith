"use client";

import { useSearchParams } from "next/navigation";
import { Kicker } from "@/components/ui/kicker";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { flattenGoals } from "@/lib/goals/view";
import { setUrlParams } from "@/lib/planning/url-state";
import type { GoalLink } from "@/lib/goals/queries";
import type { GoalNode, RowOwner } from "@/lib/goals/types";
import type { Tables } from "@/types/database.types";
import { GoalEditor } from "./GoalEditor";

/** The panel for `?goal=<id>`. */
export function GoalDetailDrawer({
  tree,
  members,
  boards,
  links,
  today,
  currentUserId,
  activeOrgId,
  orgNames,
  onGoalPatched,
}: {
  tree: GoalNode[];
  members: RowOwner[];
  boards: { id: string; name: string }[];
  links: Record<string, GoalLink[]>;
  today: string;
  currentUserId: string;
  activeOrgId: string;
  orgNames: Record<string, string>;
  onGoalPatched?: (goal: Tables<"goals">) => void;
}) {
  const goalId = useSearchParams().get("goal");
  const goals = flattenGoals(tree);
  const goal = goals.find((g) => g.id === goalId) ?? null;
  const parent = goals.find((g) => g.id === goal?.parentGoalId) ?? null;

  /** Fields save on blur, and removing a focused field from the page does not
   *  blur it: leave it first, or its last edit is lost. */
  function leaveField() {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
  }
  function open(id: string) {
    leaveField();
    setUrlParams({ goal: id }, "push");
  }
  function close() {
    leaveField();
    setUrlParams({ goal: null }, "push");
  }

  return (
    <Sheet open={goal !== null} onOpenChange={(o) => !o && close()}>
      <SheetContent
        data-scroll-container
        // Focus the panel, not its first field: on a phone that would open the
        // keyboard over a goal someone only wanted to read.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        className="w-full gap-5 overflow-y-auto outline-none max-sm:p-4 sm:max-w-lg"
      >
        {goal ? (
          <>
            <SheetHeader className="gap-1 pr-8">
              {parent ? (
                <button
                  type="button"
                  onClick={() => open(parent.id)}
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-ring max-w-full self-start truncate rounded-sm text-xs outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
                >
                  Part of {parent.name}
                </button>
              ) : (
                <Kicker>Goal</Kicker>
              )}
              <SheetTitle className="break-words">{goal.name}</SheetTitle>
              <SheetDescription className="sr-only">
                Edit this goal, its links, and its sub-goals.
              </SheetDescription>
            </SheetHeader>
            <GoalEditor
              key={goal.id}
              goal={goal}
              members={members}
              boards={boards}
              links={links[goal.id] ?? []}
              today={today}
              currentUserId={currentUserId}
              otherOrgName={
                goal.orgId === activeOrgId
                  ? null
                  : (orgNames[goal.orgId] ?? "another organization")
              }
              onClose={close}
              onOpenGoal={open}
              onGoalPatched={onGoalPatched}
            />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
