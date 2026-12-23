"use client";

import { useSearchParams } from "next/navigation";
import { usePanelFocus } from "@/components/planning/use-panel-focus";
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
import type { GoalBoard, GoalNode, RowOwner } from "@/lib/goals/types";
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
  adminOrgIds,
  onGoalPatched,
}: {
  tree: GoalNode[];
  members: RowOwner[];
  boards: GoalBoard[];
  links: Record<string, GoalLink[]>;
  today: string;
  currentUserId: string;
  activeOrgId: string;
  orgNames: Record<string, string>;
  /** Organizations the person administers, and so may edit any goal of. */
  adminOrgIds: string[];
  onGoalPatched?: (goal: Tables<"goals">) => void;
}) {
  const goalId = useSearchParams().get("goal");
  const goals = flattenGoals(tree);
  const goal = goals.find((g) => g.id === goalId) ?? null;
  const parent = goals.find((g) => g.id === goal?.parentGoalId) ?? null;

  const focus = usePanelFocus();
  const open = (id: string) => setUrlParams({ goal: id }, "push");
  const close = () => setUrlParams({ goal: null }, "push");

  return (
    <Sheet open={goal !== null} onOpenChange={(o) => !o && close()}>
      <SheetContent
        data-scroll-container
        {...focus}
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
              canEdit={
                goal.ownerId === currentUserId ||
                goal.createdBy === currentUserId ||
                adminOrgIds.includes(goal.orgId)
              }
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
