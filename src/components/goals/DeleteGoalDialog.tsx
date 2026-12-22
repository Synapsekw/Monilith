"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { attempt } from "@/lib/actions/attempt";
import { deleteGoal } from "@/lib/goals/actions";
import { countDescendants } from "@/lib/goals/view";
import { plural } from "@/lib/planning/pace";
import type { GoalNode } from "@/lib/goals/types";

/** Deleting cascades through every level, so the count covers them all. */
export function DeleteGoalDialog({
  goal,
  onDeleted,
}: {
  goal: GoalNode;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const below = countDescendants(goal);

  function confirm() {
    setError(null);
    startTransition(async () => {
      const res = await attempt(deleteGoal({ goalId: goal.id }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOpen(false);
      onDeleted();
      toast.success(`Deleted "${goal.name}"`);
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (isPending) return;
        setOpen(o);
        setError(null);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-destructive hover:text-destructive"
        >
          <Trash2 className="size-3.5" aria-hidden />
          Delete goal
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this goal?</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="text-foreground font-medium">{goal.name}</span>{" "}
            will be deleted
            {below > 0 ? (
              <>
                , along with its{" "}
                <span className="text-foreground font-medium">
                  {plural(below, "sub-goal")}
                </span>
              </>
            ) : null}
            . Linked boards and their items are not affected. This cannot be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <p role="alert" className="text-destructive text-xs">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending}
            onClick={(e) => {
              // Stay open until the server answers, so a refusal is seen here.
              e.preventDefault();
              confirm();
            }}
          >
            {isPending
              ? "Deleting…"
              : below > 0
                ? `Delete ${below + 1} goals`
                : "Delete goal"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
