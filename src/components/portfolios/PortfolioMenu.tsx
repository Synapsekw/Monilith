"use client";

import { useRef, useState, useTransition } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFieldStatus } from "@/components/ui/field-status";
import { attempt } from "@/lib/actions/attempt";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";
import { plural } from "@/lib/planning/pace";
import { deletePortfolio, updatePortfolio } from "@/lib/portfolios/actions";
import { PortfolioFields } from "./PortfolioFields";

type Named = { id: string; name: string; description: string | null };

/** Rename and delete. Render it only for people who may edit. */
export function PortfolioMenu({
  portfolio,
  boardCount,
  variant = "ghost",
  onDeleted,
}: {
  portfolio: Named;
  boardCount: number;
  variant?: "ghost" | "outline";
  onDeleted?: () => void;
}) {
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  // The dialogs have no trigger of their own to give the focus back to.
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = (e: Event) => {
    e.preventDefault();
    trigger.current?.focus();
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant={variant}
            size="icon-sm"
            className="pointer-coarse:size-11"
            aria-label={`Options for ${portfolio.name}`}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            <Pencil className="size-3.5" aria-hidden />
            Edit name and description
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setDialog("delete")}
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete portfolio
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={dialog === "edit"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="sm:max-w-md" onCloseAutoFocus={returnFocus}>
          <DialogHeader>
            <DialogTitle>Edit portfolio</DialogTitle>
            <DialogDescription>
              Everyone who can see it sees the new name.
            </DialogDescription>
          </DialogHeader>
          <EditForm portfolio={portfolio} onSaved={() => setDialog(null)} />
        </DialogContent>
      </Dialog>
      <DeleteDialog
        open={dialog === "delete"}
        onOpenChange={(o) => setDialog(o ? "delete" : null)}
        portfolio={portfolio}
        boardCount={boardCount}
        onDeleted={onDeleted}
        onCloseAutoFocus={returnFocus}
      />
    </>
  );
}

/** Mounted with the dialog, so it always starts from the saved values. */
function EditForm({
  portfolio,
  onSaved,
}: {
  portfolio: Named;
  onSaved: () => void;
}) {
  const [name, setName] = useState(portfolio.name);
  const [description, setDescription] = useState(portfolio.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const status = useFieldStatus(error);
  const submitRef = useRestoreFocusAfterPending<HTMLButtonElement>(isPending);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const res = await attempt(
            updatePortfolio({
              portfolioId: portfolio.id,
              name,
              description,
            }),
          );
          if (!res.ok) {
            setError(res.error);
            return;
          }
          onSaved();
          toast.success("Portfolio saved");
        });
      }}
    >
      <PortfolioFields
        prefix="edit-portfolio"
        name={name}
        description={description}
        onName={setName}
        onDescription={setDescription}
        nameStatus={status}
      />
      <DialogFooter>
        <Button ref={submitRef} type="submit" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteDialog({
  open,
  onOpenChange,
  portfolio,
  boardCount,
  onDeleted,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portfolio: Named;
  boardCount: number;
  onDeleted?: () => void;
  onCloseAutoFocus: (e: Event) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirm() {
    setError(null);
    startTransition(async () => {
      const res = await attempt(deletePortfolio({ portfolioId: portfolio.id }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onOpenChange(false);
      toast.success(`Deleted "${portfolio.name}"`);
      onDeleted?.();
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (isPending) return;
        setError(null);
        onOpenChange(o);
      }}
    >
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this portfolio?</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="text-foreground font-medium">
              {portfolio.name}
            </span>{" "}
            will be deleted, with the notes, budgets and priorities set in it.
            {boardCount > 0
              ? ` Its ${plural(boardCount, "board")} and their items stay where they are.`
              : ""}{" "}
            This cannot be undone.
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
            {isPending ? "Deleting…" : "Delete portfolio"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
