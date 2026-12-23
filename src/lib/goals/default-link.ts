import { looksDoneLabel } from "@/lib/boards/work-guess";
import type { GoalLink } from "@/lib/goals/queries";
import type { StatusColumn } from "@/lib/portfolios/queries";

/**
 * Default "done" option ids for a status column: the shared Work tracking
 * guess (`looksDoneLabel`), so the suggestion matches what boards, Today and
 * folders treat as done. Only a starting point: the user's saved mapping is
 * what counts afterwards.
 */
export function defaultDoneOptionIds(
  column: StatusColumn | undefined,
): string[] {
  if (!column) return [];
  return column.options.filter((o) => looksDoneLabel(o.label)).map((o) => o.id);
}

/**
 * A new link's starting mapping. Prefers a column that has a done-looking
 * option. When none does, nothing counts as done yet and the panel asks for a
 * choice: counting every status as done would report the goal as finished.
 */
export function defaultGoalLink(
  boardId: string,
  columns: StatusColumn[],
): GoalLink {
  const column =
    columns.find((c) => defaultDoneOptionIds(c).length > 0) ?? columns[0];
  return {
    boardId,
    doneColumnId: column?.id ?? null,
    doneOptionIds: defaultDoneOptionIds(column),
  };
}
