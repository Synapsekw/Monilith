"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import { PaceBar } from "@/components/planning/PaceBar";
import { PersonAvatar } from "@/components/planning/PersonAvatar";
import { usePanelFocus } from "@/components/planning/use-panel-focus";
import { Button } from "@/components/ui/button";
import { Kicker } from "@/components/ui/kicker";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { attempt } from "@/lib/actions/attempt";
import { formatDay, plural, percent } from "@/lib/planning/pace";
import {
  removePortfolioBoard,
  restorePortfolioBoard,
} from "@/lib/portfolios/actions";
import { boardProgress } from "@/lib/portfolios/view";
import type { PortfolioRow, RowOwner } from "@/lib/portfolios/types";
import type { Tables } from "@/types/database.types";
import { BoardEditor } from "./BoardEditor";
import { HealthPill } from "./HealthPill";
import { PriorityPill } from "./PriorityPill";
import { boardName, boardPace, money } from "./words";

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
  const focus = usePanelFocus();
  return (
    <Sheet open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        data-scroll-container
        {...focus}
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

  /** From the row as it was deleted: an edit may have been saved on the way. */
  async function undo(was: Tables<"portfolio_boards">) {
    const res = await attempt(
      restorePortfolioBoard({
        portfolioId,
        boardId: was.board_id,
        position: was.position,
        ownerUserId: was.owner_user_id,
        priority: was.priority,
        budget: was.budget,
        healthOverride: was.health_override,
        statusNote: was.status_note,
        doneColumnId: was.done_column_id,
        doneOptionIds: was.done_option_ids as string[],
      }),
    );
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
            const res = await attempt(
              removePortfolioBoard({
                placementId: row.id,
                portfolioId,
              }),
            );
            if (!res.ok) {
              setError(res.error);
              return;
            }
            onRemoved();
            toast.success(`Removed ${boardName(row)} from the portfolio`, {
              action: {
                label: "Undo",
                onClick: () => void undo(res.data.placement),
              },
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
