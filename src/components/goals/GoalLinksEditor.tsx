"use client";

import { useState, useTransition } from "react";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { DoneMappingFields } from "@/components/goals/DoneMappingFields";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { attempt } from "@/lib/actions/attempt";
import { getStatusColumnsForBoard, setGoalLinks } from "@/lib/goals/actions";
import {
  defaultDoneOptionIds,
  defaultGoalLink,
} from "@/lib/goals/default-link";
import type { GoalLink } from "@/lib/goals/queries";
import type { GoalBoard, GoalNode } from "@/lib/goals/types";
import type { StatusColumn } from "@/lib/portfolios/queries";

/**
 * The boards an "auto_boards" goal counts, each with its done mapping. Every
 * change replaces the whole link set; `setGoalLinks` revalidates "/goals", and
 * that single re-render is the reconcile.
 */
export function GoalLinksEditor({
  goal,
  links,
  boards,
}: {
  goal: GoalNode;
  links: GoalLink[];
  boards: GoalBoard[];
}) {
  const [isPending, startTransition] = useTransition();
  const [addBoard, setAddBoard] = useState("");
  const [expandedBoardId, setExpandedBoardId] = useState<string | null>(null);
  const [columnsByBoard, setColumnsByBoard] = useState<
    Record<string, StatusColumn[]>
  >({});
  const [loadingBoardId, setLoadingBoardId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const boardName = (id: string) =>
    boards.find((b) => b.id === id)?.name ?? "A board you cannot open";
  const counts = new Map(goal.boardCounts?.map((c) => [c.boardId, c]));
  const linked = new Set(links.map((l) => l.boardId));
  const addable = boards.filter(
    (b) => b.orgId === goal.orgId && !linked.has(b.id),
  );

  function saveLinks(next: GoalLink[]) {
    setError(null);
    startTransition(async () => {
      const res = await attempt(
        setGoalLinks({
          goalId: goal.id,
          links: next.map((l) => ({
            boardId: l.boardId,
            doneColumnId: l.doneColumnId,
            doneOptionIds: l.doneOptionIds,
          })),
        }),
      );
      if (!res.ok) setError(res.error);
    });
  }
  const updateLink = (boardId: string, change: (l: GoalLink) => GoalLink) =>
    saveLinks(links.map((l) => (l.boardId === boardId ? change(l) : l)));

  function toggleExpand(boardId: string) {
    setError(null);
    if (expandedBoardId === boardId) {
      setExpandedBoardId(null);
      return;
    }
    setExpandedBoardId(boardId);
    if (columnsByBoard[boardId]) return; // cached — no refetch
    setLoadingBoardId(boardId);
    startTransition(async () => {
      const res = await attempt(getStatusColumnsForBoard(boardId));
      setLoadingBoardId(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setColumnsByBoard((prev) => ({ ...prev, [boardId]: res.data.columns }));
    });
  }

  function onAddBoard() {
    const boardId = addBoard;
    if (!boardId) return;
    setError(null);
    startTransition(async () => {
      const res = await attempt(getStatusColumnsForBoard(boardId));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setAddBoard("");
      saveLinks([...links, defaultGoalLink(boardId, res.data.columns)]);
    });
  }

  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">Linked boards</h3>
      {links.length === 0 ? (
        <p className="text-muted-foreground text-xs">No boards linked yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {links.map((l) => {
            const open = expandedBoardId === l.boardId;
            const panelId = `done-map-${l.boardId}`;
            const name = boardName(l.boardId);
            const count = counts.get(l.boardId);
            return (
              <li key={l.boardId}>
                <div className="flex items-center gap-2 px-3 py-2">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={panelId}
                    aria-label={`Edit done mapping for ${name}`}
                    onClick={() => toggleExpand(l.boardId)}
                    className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left text-sm outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
                  >
                    {open ? (
                      <ChevronDown
                        className="text-muted-foreground size-3.5 shrink-0"
                        aria-hidden
                      />
                    ) : (
                      <ChevronRight
                        className="text-muted-foreground size-3.5 shrink-0"
                        aria-hidden
                      />
                    )}
                    <span className="truncate">{name}</span>
                  </button>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {l.doneOptionIds.length === 0
                      ? "Choose what counts as done"
                      : count
                        ? `${count.done} of ${count.total} done`
                        : null}
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 pointer-coarse:size-11"
                    aria-label={`Remove ${name}`}
                    disabled={isPending}
                    onClick={() =>
                      saveLinks(links.filter((x) => x.boardId !== l.boardId))
                    }
                  >
                    <X className="size-3.5" aria-hidden />
                  </Button>
                </div>
                {open ? (
                  <div id={panelId} className="border-t px-3 pt-2 pb-3">
                    <DoneMappingFields
                      idPrefix={panelId}
                      columns={columnsByBoard[l.boardId] ?? []}
                      loading={loadingBoardId === l.boardId}
                      doneColumnId={l.doneColumnId}
                      doneOptionIds={l.doneOptionIds}
                      onColumnChange={(columnId) =>
                        updateLink(l.boardId, (x) => ({
                          ...x,
                          doneColumnId: columnId,
                          doneOptionIds: defaultDoneOptionIds(
                            columnsByBoard[l.boardId]?.find(
                              (c) => c.id === columnId,
                            ),
                          ),
                        }))
                      }
                      onToggleOption={(optionId) =>
                        updateLink(l.boardId, (x) => ({
                          ...x,
                          doneOptionIds: x.doneOptionIds.includes(optionId)
                            ? x.doneOptionIds.filter((id) => id !== optionId)
                            : [...x.doneOptionIds, optionId],
                        }))
                      }
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
      {addable.length > 0 ? (
        <div className="flex items-center gap-2">
          <Select
            aria-label="Add a board"
            className="flex-1"
            value={addBoard}
            onChange={(e) => setAddBoard(e.target.value)}
          >
            <option value="">Add a board…</option>
            {addable.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!addBoard || isPending}
            onClick={onAddBoard}
          >
            Add
          </Button>
        </div>
      ) : null}
      <p className="text-muted-foreground text-xs">
        Only top-level items on these boards are counted.
      </p>
    </section>
  );
}
