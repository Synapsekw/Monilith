"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";

import {
  addBoardToPortfolio,
  getStatusColumnsForBoard,
} from "@/lib/portfolios/actions";
import type { StatusColumn } from "@/lib/portfolios/queries";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { DoneMappingFields } from "@/components/goals/DoneMappingFields";
import { defaultDoneOptionIds } from "@/lib/goals/default-link";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";

const SELECT_CLASS =
  "border-input bg-transparent focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full min-w-0 rounded-lg border pointer-coarse:min-h-11 pointer-coarse:text-base px-2.5 text-sm transition-colors outline-none focus-visible:ring-3 disabled:opacity-50 dark:bg-input/30";

export function AddBoardDialog({
  portfolioId,
  boards,
}: {
  portfolioId: string;
  boards: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [boardId, setBoardId] = useState<string>("");
  const [columns, setColumns] = useState<StatusColumn[]>([]);
  const [loadingColumns, setLoadingColumns] = useState(false);
  const [doneColumnId, setDoneColumnId] = useState<string | null>(null);
  const [doneOptionIds, setDoneOptionIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // Both error paths — loading a board's columns and adding the board — are
  // about the board the user picked, so the select owns the message.
  const boardStatus = useFieldStatus(error);
  // The dialog only stays mounted when the add fails; that is the case where
  // the submit button has to take back the focus its `disabled` dropped.
  const submitRef = useRestoreFocusAfterPending<HTMLButtonElement>(isPending);

  function reset() {
    setBoardId("");
    setColumns([]);
    setDoneColumnId(null);
    setDoneOptionIds([]);
    setError(null);
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  /** Apply the default "done" mapping for a freshly selected status column. */
  function applyColumnDefaults(column: StatusColumn | undefined) {
    if (!column) {
      setDoneColumnId(null);
      setDoneOptionIds([]);
      return;
    }
    setDoneColumnId(column.id);
    setDoneOptionIds(defaultDoneOptionIds(column));
  }

  async function onBoardChange(nextBoardId: string) {
    setBoardId(nextBoardId);
    setError(null);
    setColumns([]);
    setDoneColumnId(null);
    setDoneOptionIds([]);
    if (!nextBoardId) return;

    setLoadingColumns(true);
    const res = await getStatusColumnsForBoard(nextBoardId);
    setLoadingColumns(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setColumns(res.data.columns);
    applyColumnDefaults(res.data.columns[0]);
  }

  function submit() {
    if (!boardId) return;
    setError(null);
    startTransition(async () => {
      const res = await addBoardToPortfolio({
        portfolioId,
        boardId,
        doneColumnId,
        doneOptionIds: doneColumnId ? doneOptionIds : [],
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // addBoardToPortfolio revalidates the portfolio path, so the new row
      // arrives with the action response — no client refresh.
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" disabled={boards.length === 0}>
          <Plus aria-hidden />
          Add board
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add board to portfolio</DialogTitle>
          <DialogDescription>
            Pick a board and choose which status counts as “done” so progress
            can be calculated.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-board-select">Board</Label>
            <select
              id="add-board-select"
              className={SELECT_CLASS}
              value={boardId}
              onChange={(e) => void onBoardChange(e.target.value)}
              {...boardStatus.controlProps}
            >
              <option value="" disabled>
                Select a board…
              </option>
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {boardId ? (
            <DoneMappingFields
              idPrefix="add-board"
              columns={columns}
              loading={loadingColumns}
              doneColumnId={doneColumnId}
              doneOptionIds={doneOptionIds}
              onColumnChange={(columnId) =>
                columnId === null
                  ? applyColumnDefaults(undefined)
                  : applyColumnDefaults(columns.find((c) => c.id === columnId))
              }
              onToggleOption={(optionId) =>
                setDoneOptionIds((prev) =>
                  prev.includes(optionId)
                    ? prev.filter((id) => id !== optionId)
                    : [...prev, optionId],
                )
              }
            />
          ) : null}

          <FieldStatus field={boardStatus} />

          <DialogFooter>
            <Button
              ref={submitRef}
              type="submit"
              disabled={isPending || !boardId}
            >
              {isPending ? "Adding…" : "Add board"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
