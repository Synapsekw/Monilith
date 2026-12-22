"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { PaceBar } from "@/components/planning/PaceBar";
import { PersonAvatar } from "@/components/planning/PersonAvatar";
import { Button } from "@/components/ui/button";
import { Kicker } from "@/components/ui/kicker";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatDay, plural } from "@/lib/planning/pace";
import {
  removePortfolioBoard,
  restorePortfolioBoard,
} from "@/lib/portfolios/actions";
import { boardProgress } from "@/lib/portfolios/view";
import type { PortfolioRow, RowOwner } from "@/lib/portfolios/types";
import { BoardEditor } from "./BoardEditor";
import { HealthPill } from "./HealthPill";
import { PriorityPill } from "./PriorityPill";
import { boardName, boardPace, money, percent } from "./words";

/** The panel for `?board=<placement id>`. */
export function BoardPanel({
  portfolioId,
  row,
  members,
  today,
  canEdit,
  onClose,
}: {
  portfolioId: string;
  row: PortfolioRow | null;
  members: RowOwner[];
  today: string;
  canEdit: boolean;
  onClose: () => void;
}) {
  function close() {
    // Fields save on blur, and removing a focused field from the page does not
    // blur it: leave it first, or its last edit is lost.
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    onClose();
  }
  return (
    <Sheet open={row !== null} onOpenChange={(o) => !o && close()}>
      <SheetContent
        data-scroll-container
        // Focus the panel, not its first field: on a phone that would open the
        // keyboard over a board someone only wanted to read.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        className="w-full gap-5 overflow-y-auto outline-none max-sm:p-4 sm:max-w-lg"
      >
        {row ? (
          <>
            <SheetHeader className="gap-1 pr-8">
              <Kicker>Board in this portfolio</Kicker>
              <SheetTitle className="break-words">{boardName(row)}</SheetTitle>
              <SheetDescription className="sr-only">
                {canEdit
                  ? "Progress, and the health, note, owner, priority and budget set in this portfolio."
                  : "Progress and what is set for this board in this portfolio."}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-5">
              <Standing row={row} today={today} />
              {canEdit ? (
                <BoardEditor
                  key={row.id}
                  portfolioId={portfolioId}
                  row={row}
                  members={members}
                />
              ) : (
                <ReadOnly row={row} />
              )}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                {row.readable ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/boards/${row.boardId}`}>
                      <ArrowUpRight className="size-3.5" aria-hidden />
                      Open board
                    </Link>
                  </Button>
                ) : (
                  <span />
                )}
                {canEdit ? (
                  <RemoveButton
                    portfolioId={portfolioId}
                    row={row}
                    onRemoved={onClose}
                  />
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Standing({ row, today }: { row: PortfolioRow; today: string }) {
  const progress = boardProgress(row);
  if (!row.readable)
    return (
      <p className="bg-surface text-muted-foreground rounded-lg border p-4 text-sm">
        You do not have access to this board, so its name and progress are
        hidden. Its owner can share it with you.
      </p>
    );
  return (
    <div className="bg-surface rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-heading text-3xl font-semibold tracking-tight tabular-nums">
          {progress === null ? "No progress" : percent(progress)}
        </span>
        <span className="text-right">
          <HealthPill row={row} explain />
        </span>
      </div>
      <PaceBar
        size="lg"
        className="mt-2"
        progress={progress}
        start={row.timelineStart}
        end={row.timelineEnd}
        today={today}
      />
      <p className="mt-1.5 text-sm">{boardPace(row, today)}</p>
      <p className="text-muted-foreground text-xs">
        {row.doneColumnId === null
          ? plural(row.totalItems, "item")
          : `${row.doneItems} of ${plural(row.totalItems, "item")} done`}
        {row.overdueItems > 0 ? `, ${row.overdueItems} overdue` : ""}.
        {row.timelineStart && row.timelineEnd
          ? ` ${formatDay(row.timelineStart, today)} to ${formatDay(row.timelineEnd, today)}.`
          : ""}
      </p>
    </div>
  );
}

function ReadOnly({ row }: { row: PortfolioRow }) {
  return (
    <dl className="[&_dt]:text-muted-foreground grid grid-cols-2 gap-x-3 gap-y-4 text-sm [&_dt]:mb-1 [&_dt]:text-xs">
      <div className="col-span-2">
        <dt>Status note</dt>
        <dd className="break-words whitespace-pre-line">
          {row.statusNote ?? "None"}
        </dd>
      </div>
      <div>
        <dt>Owner</dt>
        <dd>
          {row.ownerUserId ? (
            <PersonAvatar person={row.owner} named />
          ) : (
            "No owner"
          )}
        </dd>
      </div>
      <div>
        <dt>Priority</dt>
        <dd>
          <PriorityPill priority={row.priority} />
        </dd>
      </div>
      <div>
        <dt>Budget</dt>
        <dd className="tabular-nums">
          {row.budget === null ? "None" : money(row.budget)}
        </dd>
      </div>
    </dl>
  );
}

function RemoveButton({
  portfolioId,
  row,
  onRemoved,
}: {
  portfolioId: string;
  row: PortfolioRow;
  onRemoved: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function undo() {
    const res = await restorePortfolioBoard({
      portfolioId,
      boardId: row.boardId,
      position: row.position,
      ownerUserId: row.ownerUserId,
      priority: row.priority,
      budget: row.budget,
      healthOverride: row.healthOverride,
      statusNote: row.statusNote,
      doneColumnId: row.doneColumnId,
      doneOptionIds: row.doneOptionIds,
    });
    if (res.ok) toast.success(`${boardName(row)} is back in the portfolio`);
    else toast.error(`${boardName(row)} was not put back. ${res.error}`);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        disabled={isPending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const res = await removePortfolioBoard({
              placementId: row.id,
              portfolioId,
            });
            if (!res.ok) {
              setError(res.error);
              return;
            }
            onRemoved();
            toast.success(`Removed ${boardName(row)} from the portfolio`, {
              action: { label: "Undo", onClick: () => void undo() },
            });
          });
        }}
      >
        {isPending ? "Removing…" : "Remove from portfolio"}
      </Button>
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}
