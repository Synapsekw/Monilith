"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { attempt } from "@/lib/actions/attempt";
import { addBoardsToPortfolio } from "@/lib/portfolios/actions";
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
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";
import { plural } from "@/lib/planning/pace";
import { BoardPicker, boardNames } from "./BoardPicker";

export function AddBoardsDialog({
  portfolioId,
  boards,
}: {
  portfolioId: string;
  /** Boards that are not in the portfolio yet. */
  boards: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const status = useFieldStatus(error);
  const submitRef = useRestoreFocusAfterPending<HTMLButtonElement>(isPending);

  function onOpenChange(next: boolean) {
    if (isPending) return;
    setOpen(next);
    if (next) return;
    setChosen([]);
    setError(null);
  }

  function submit() {
    if (chosen.length === 0) {
      setError("Choose at least one board.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await attempt(
        addBoardsToPortfolio({
          portfolioId,
          boardIds: chosen,
        }),
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { added, failed } = res.data;
      if (failed.length > 0) {
        // Stay open with only what is left, so trying again adds nothing twice.
        const ids = failed.map((f) => f.boardId);
        setChosen(ids);
        setError(
          `${added > 0 ? `Added ${plural(added, "board")}. ` : ""}Not added: ${boardNames(ids, boards)}. ${failed[0]!.error}`,
        );
        return;
      }
      setOpen(false);
      setChosen([]);
      toast.success(`Added ${plural(added, "board")}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" size="sm">
          <Plus className="size-4" aria-hidden />
          Add boards
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add boards</DialogTitle>
          <DialogDescription>
            They join with their current progress and dates.
          </DialogDescription>
        </DialogHeader>
        {boards.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Every board you can open is already in this portfolio.
          </p>
        ) : (
          <form
            noValidate
            className="flex min-w-0 flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <BoardPicker
              boards={boards}
              chosen={chosen}
              onChange={setChosen}
              describedBy={status.controlProps["aria-describedby"]}
            />
            <FieldStatus field={status} />
            <DialogFooter>
              <Button ref={submitRef} type="submit" disabled={isPending}>
                {isPending
                  ? "Adding…"
                  : chosen.length > 1
                    ? `Add ${chosen.length} boards`
                    : "Add board"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
