"use client";

import { useMemo, useState } from "react";
import { CellRenderer } from "@/components/boards/cells";
import type { EditorMember } from "@/components/boards/cells/editors";
import type { BoardCache, CacheColumn } from "@/lib/boards/cache";
import {
  boardWorkRule,
  isOverdue,
  localTodayISO,
  workStatusOf,
} from "@/lib/boards/overdue";
import { effectivePriority } from "@/lib/boards/priority";
import { useLoadedBoardCache } from "@/lib/boards/use-board-cache";

/** The group the item sits in, with the group's own colour. */
export function ItemGroupLabel({
  itemId,
  boardId,
}: {
  itemId: string;
  boardId: string;
}) {
  const { data: cache } = useLoadedBoardCache(boardId);
  const groupId = cache?.items.find((i) => i.id === itemId)?.group_id;
  const group = cache?.groups.find((g) => g.id === groupId);
  if (!group) return null;
  return (
    <span className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: group.color }}
      />
      <span className="truncate">{group.name}</span>
    </span>
  );
}

/** The board's priority column: the dedicated kind, else a choice column that
 *  is named Priority. */
function priorityColumn(columns: readonly CacheColumn[]) {
  return (
    columns.find((c) => c.kind === "priority") ??
    columns.find(
      (c) =>
        (c.kind === "status" || c.kind === "dropdown") &&
        /^priority$/i.test(c.name.trim()),
    ) ??
    null
  );
}

/** True when the cell would draw nothing. */
function isUnset(kind: string, value: unknown, dependents: number): boolean {
  // Enough dependents make an item critical without a stored level.
  if (kind === "priority" && effectivePriority(value, dependents).auto)
    return false;
  if (typeof value !== "object" || value === null) return true;
  const v = value as {
    optionId?: string | null;
    optionIds?: string[];
    userIds?: string[];
    date?: string | null;
    level?: string;
  };
  if (kind === "priority") return !v.level;
  if (kind === "status") return !v.optionId;
  if (kind === "dropdown") return !v.optionIds?.length;
  if (kind === "people") return !v.userIds?.length;
  return !v.date;
}

/**
 * Where the item stands, readable from every tab: status, owner, due date and
 * priority. The columns are the ones Work tracking resolves, under the board's
 * own names. Read only; the Fields tab edits them. Renders from the board
 * cache a view already loaded, so it adds no request.
 */
export function ItemSummary({
  itemId,
  boardId,
  members,
}: {
  itemId: string;
  boardId: string;
  members: EditorMember[];
}) {
  const { data: cache } = useLoadedBoardCache(boardId);
  if (!cache) return null;
  return <Summary cache={cache} itemId={itemId} members={members} />;
}

function Summary({
  cache,
  itemId,
  members,
}: {
  cache: BoardCache;
  itemId: string;
  members: EditorMember[];
}) {
  const [todayISO] = useState(() => localTodayISO());
  const { columns, board, cellValues, dependencies } = cache;
  const rule = useMemo(() => boardWorkRule(columns, board), [columns, board]);
  const values = useMemo(
    () =>
      new Map(
        cellValues
          .filter((c) => c.item_id === itemId)
          .map((c) => [c.column_id, c.value]),
      ),
    [cellValues, itemId],
  );
  const dependents = useMemo(
    () => dependencies.filter((d) => d.predecessor_id === itemId).length,
    [dependencies, itemId],
  );

  const shown = [
    ...new Set([
      rule.statusColumn,
      rule.ownerColumn,
      rule.dueColumn,
      priorityColumn(columns),
    ]),
  ].filter((c) => c !== null);
  if (shown.length === 0) return null;

  const status = rule.statusColumn
    ? workStatusOf(values.get(rule.statusColumn.id) ?? null, rule)
    : null;

  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {shown.map((column) => {
        const value = values.get(column.id) ?? null;
        return (
          <div key={column.id} className="flex max-w-full min-w-0 flex-col">
            <dt className="text-muted-foreground max-w-40 truncate text-xs">
              {column.name}
            </dt>
            <dd className="flex min-h-7 min-w-0 items-center text-sm">
              {isUnset(column.kind, value, dependents) ? (
                <span className="text-muted-foreground">Not set</span>
              ) : (
                <CellRenderer
                  kind={column.kind}
                  value={value}
                  settings={column.settings as Record<string, unknown>}
                  members={members}
                  overdue={
                    column.id === rule.dueColumn?.id &&
                    status !== "done" &&
                    isOverdue(value, todayISO)
                  }
                  dependents={dependents}
                />
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
