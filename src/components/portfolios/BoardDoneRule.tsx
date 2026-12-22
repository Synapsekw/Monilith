"use client";

import { useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { DoneMappingFields } from "@/components/goals/DoneMappingFields";
import { Button } from "@/components/ui/button";
import { attempt } from "@/lib/actions/attempt";
import { defaultDoneOptionIds } from "@/lib/goals/default-link";
import {
  getStatusColumnsForBoard,
  updatePortfolioPlacement,
} from "@/lib/portfolios/actions";
import type { PortfolioRow } from "@/lib/portfolios/types";

/** Which statuses count as done on this board, inside this portfolio only.
 *  The board's columns are read when the section is opened. */
export function BoardDoneRule({
  portfolioId,
  row,
}: {
  portfolioId: string;
  row: PortfolioRow;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const q = useQuery({
    queryKey: ["board-status-columns", row.boardId],
    enabled: open,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await attempt(getStatusColumnsForBoard(row.boardId));
      if (!res.ok) throw new Error(res.error);
      return res.data.columns;
    },
  });

  function save(doneColumnId: string | null, doneOptionIds: string[]) {
    setError(null);
    startTransition(async () => {
      const res = await attempt(
        updatePortfolioPlacement({
          placementId: row.id,
          portfolioId,
          doneColumnId,
          doneOptionIds,
        }),
      );
      if (!res.ok) setError(res.error);
    });
  }

  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="focus-visible:ring-ring flex items-center gap-1.5 rounded-sm text-sm font-medium outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
      >
        <Chevron className="size-4" aria-hidden />
        What counts as done
      </button>
      {row.doneColumnId === null && !open ? (
        <p className="text-muted-foreground mt-1 text-xs">
          Nothing is chosen yet, so this board shows no progress.
        </p>
      ) : null}
      {open ? (
        // One change at a time: each builds on what the last one saved.
        <fieldset disabled={isPending} className="mt-2 min-w-0">
          <legend className="sr-only">What counts as done</legend>
          {q.isError ? (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="text-xs">
                The statuses could not be loaded. {q.error.message}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void q.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : (
            <DoneMappingFields
              idPrefix="board-done"
              columns={q.data ?? []}
              loading={q.isPending}
              doneColumnId={row.doneColumnId}
              doneOptionIds={row.doneOptionIds}
              onColumnChange={(id) =>
                save(id, defaultDoneOptionIds(q.data?.find((c) => c.id === id)))
              }
              onToggleOption={(id) =>
                save(
                  row.doneColumnId,
                  row.doneOptionIds.includes(id)
                    ? row.doneOptionIds.filter((o) => o !== id)
                    : [...row.doneOptionIds, id],
                )
              }
            />
          )}
          {error ? (
            <p role="alert" className="text-destructive mt-1.5 text-xs">
              {error}
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </div>
  );
}
