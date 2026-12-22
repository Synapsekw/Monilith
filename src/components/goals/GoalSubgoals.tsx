import type { GoalNode, RowOwner } from "@/lib/goals/types";
import { GoalStatusPill } from "./GoalStatusPill";
import { NewGoalDialog } from "./NewGoalDialog";

export function GoalSubgoals({
  goal,
  members,
  boards,
  today,
  currentUserId,
  canAdd,
  onOpenGoal,
}: {
  goal: GoalNode;
  members: RowOwner[];
  boards: { id: string; name: string }[];
  today: string;
  currentUserId: string;
  canAdd: boolean;
  onOpenGoal: (id: string) => void;
}) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Sub-goals</h3>
        {canAdd ? (
          <NewGoalDialog
            members={members}
            boards={boards}
            today={today}
            currentUserId={currentUserId}
            parent={{ id: goal.id, name: goal.name }}
          />
        ) : null}
      </div>
      {goal.children.length === 0 ? (
        <p className="text-muted-foreground text-xs">None yet.</p>
      ) : (
        <>
          <ul className="divide-y rounded-lg border">
            {goal.children.map((c) => (
              <li
                key={c.id}
                className="hover:bg-state-hover relative flex items-center gap-3 px-3 py-2.5 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenGoal(c.id)}
                  className="focus-visible:ring-ring min-w-0 flex-1 truncate rounded-sm text-left text-sm outline-none after:absolute after:inset-0 focus-visible:ring-2"
                >
                  {c.name}
                </button>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {c.progress === null
                    ? null
                    : `${Math.round(c.progress * 100)}%`}
                </span>
                <GoalStatusPill status={c.status} />
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-xs">
            {goal.progressMode === "auto_subgoals"
              ? "This goal's progress is the average of its sub-goals."
              : "Tracked separately. They do not change this goal's progress."}
          </p>
        </>
      )}
    </section>
  );
}
