import { daysBetween, plural } from "@/lib/planning/pace";
import type { GoalNode, GoalStatus } from "./types";

/** Pure rules for the Goals page: what matches, in which order, and in what words. */

export type GoalQuick = "attention" | "due" | "review";
export type GoalSort = "attention" | "due" | "progress" | "name";
export type GoalFilters = {
  q: string;
  status: GoalStatus | "all";
  owner: string;
  quick: GoalQuick | null;
};

export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  on_track: "On track",
  at_risk: "At risk",
  off_track: "Off track",
  done: "Done",
};

const RANK: Record<GoalStatus, number> = {
  off_track: 0,
  at_risk: 1,
  on_track: 2,
  done: 3,
};

export function flattenGoals(tree: GoalNode[]): GoalNode[] {
  return tree.flatMap((g) => [g, ...flattenGoals(g.children)]);
}

/** All levels below: the database deletes them with the goal. */
export function countDescendants(goal: GoalNode): number {
  return goal.children.reduce((n, c) => n + 1 + countDescendants(c), 0);
}

/** The hand-set status says something else than pace does. */
export function statusDisagrees(goal: GoalNode): boolean {
  return (
    goal.status !== "done" &&
    goal.autoHealth !== null &&
    goal.progress !== 1 &&
    goal.autoHealth !== goal.status
  );
}

export function isDueSoon(goal: GoalNode, today: string): boolean {
  if (goal.status === "done" || !goal.dueDate) return false;
  const d = daysBetween(today, goal.dueDate);
  return d >= 0 && d <= 30;
}

/** The one-line measure under a goal's name. */
export function goalReadout(goal: GoalNode, linkedBoards: number): string {
  switch (goal.progressMode) {
    case "manual_number": {
      if (goal.targetValue === null) return "No target set";
      const start = goal.startValue ?? 0;
      const now = goal.currentValue ?? start;
      const unit = goal.unit ? ` ${goal.unit}` : "";
      // "8 of 4 hours" reads as overshoot when the number is meant to fall.
      return goal.targetValue < start
        ? `Now ${now}, target ${goal.targetValue}${unit}`
        : `${now} of ${goal.targetValue}${unit}`;
    }
    case "auto_boards":
      return linkedBoards === 0
        ? "No boards linked"
        : plural(linkedBoards, "linked board");
    case "auto_subgoals":
      return goal.children.length === 0
        ? "No sub-goals yet"
        : `Average of ${plural(goal.children.length, "sub-goal")}`;
    case "manual_percent":
      return goal.percent === null
        ? "No progress recorded"
        : "Percentage set by hand";
  }
}

export function sortGoals(tree: GoalNode[], sort: GoalSort): GoalNode[] {
  const due = (g: GoalNode) => g.dueDate ?? "9999";
  const byDue = (a: GoalNode, b: GoalNode) =>
    due(a) < due(b) ? -1 : due(a) > due(b) ? 1 : 0;
  const byName = (a: GoalNode, b: GoalNode) => a.name.localeCompare(b.name);
  const compare = (a: GoalNode, b: GoalNode): number => {
    switch (sort) {
      case "name":
        return byName(a, b);
      case "due":
        return byDue(a, b) || byName(a, b);
      case "progress":
        return (b.progress ?? -1) - (a.progress ?? -1) || byName(a, b);
      case "attention":
        return RANK[a.status] - RANK[b.status] || byDue(a, b) || byName(a, b);
    }
  };
  return tree
    .slice()
    .sort(compare)
    .map((g) => ({ ...g, children: sortGoals(g.children, sort) }));
}

/** Ids of the goals that themselves match, at any depth. */
export function matchGoals(
  tree: GoalNode[],
  filters: GoalFilters,
  today: string,
): Set<string> {
  const q = filters.q.trim().toLowerCase();
  return new Set(
    flattenGoals(tree)
      .filter((g) => {
        if (q && !g.name.toLowerCase().includes(q)) return false;
        if (filters.status !== "all" && g.status !== filters.status)
          return false;
        if (filters.owner && g.ownerId !== filters.owner) return false;
        switch (filters.quick) {
          case "attention":
            return g.status === "at_risk" || g.status === "off_track";
          case "due":
            return isDueSoon(g, today);
          case "review":
            return statusDisagrees(g);
          case null:
            return true;
        }
      })
      .map((g) => g.id),
  );
}

/** Keep matches and every ancestor of a match; drop the rest. */
export function pruneGoals(tree: GoalNode[], hit: Set<string>): GoalNode[] {
  return tree.flatMap((g) => {
    const children = pruneGoals(g.children, hit);
    return hit.has(g.id) || children.length > 0 ? [{ ...g, children }] : [];
  });
}
