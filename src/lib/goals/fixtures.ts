import type { GoalNode } from "./types";

/** A complete goal for tests; override what the test is about. */
export function goalNode(over: Partial<GoalNode> = {}): GoalNode {
  return {
    id: "g1",
    orgId: "o1",
    parentGoalId: null,
    name: "Goal",
    description: null,
    ownerId: "u1",
    createdBy: "u1",
    workspaceId: null,
    progressMode: "manual_percent",
    status: "on_track",
    startValue: null,
    currentValue: null,
    targetValue: null,
    unit: null,
    percent: 50,
    startDate: null,
    dueDate: null,
    position: 0,
    children: [],
    progress: 0.5,
    autoHealth: null,
    owner: null,
    ...over,
  };
}
