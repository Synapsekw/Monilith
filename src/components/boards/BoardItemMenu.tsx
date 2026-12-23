"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";

import {
  archiveBoard,
  duplicateBoard,
  renameBoard,
  restoreBoard,
} from "@/lib/boards/actions";
import { showMutationError, showUndoToast } from "@/lib/ui/mutation-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import type { FolderSummary } from "@/lib/folders/types";
import { MoveToFolderMenu } from "@/components/boards/MoveToFolderMenu";
import { useNavIsGuest } from "@/components/boards/nav-guest";

export function BoardItemMenu({
  board,
  isActive,
  folders = [],
  currentFolderId = null,
}: {
  board: { id: string; name: string };
  isActive: boolean;
  folders?: FolderSummary[];
  currentFolderId?: string | null;
}) {
  const router = useRouter();
  // A guest cannot file boards: no Move to folder (see nav-guest).
  const isGuest = useNavIsGuest();
  const [isPending, startTransition] = useTransition();
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState(board.name);
  const [error, setError] = useState<string | null>(null);
  // A rename failure is the name field's problem — it must be that Input's
  // accessible description, not loose red text under it.
  const renameStatus = useFieldStatus(error);
  // Save disables itself for the transition and the dialog only closes on
  // SUCCESS, so a failed rename leaves the keyboard user on <body>.
  const saveRef = useRestoreFocusAfterPending<HTMLButtonElement>(isPending);

  function submitRename() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === board.name) {
      setRenameOpen(false);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await renameBoard({ boardId: board.id, name: trimmed });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // No router.refresh(): renameBoard expires `boards:user:<me>` (updateTag),
      // so its own response already carries the re-rendered route. A client
      // refresh here was a second full render of the same tree.
      setRenameOpen(false);
    });
  }

  function doDuplicate() {
    startTransition(async () => {
      const res = await duplicateBoard({ boardId: board.id });
      if (!res.ok) {
        // The dropdown has already closed, so there's no inline surface to host
        // the message — toast it (delete keeps its AlertDialog open and shows
        // the error inline instead).
        showMutationError(
          "Couldn't duplicate the board.",
          new Error(res.error),
        );
        return;
      }
      // Success needs no client refresh: duplicateBoard's updateTag re-renders
      // the route (and the sidebar list) inside the action response.
    });
  }

  function doDelete() {
    setError(null);
    startTransition(async () => {
      const res = await archiveBoard({ boardId: board.id });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDeleteOpen(false);
      // Reversible: offer an immediate Undo that restores the board, then bring
      // it back into view. Trash is the durable recovery path once this expires.
      showUndoToast("Board moved to Trash", () => {
        startTransition(async () => {
          const undo = await restoreBoard({ boardId: board.id });
          if (!undo.ok) {
            showMutationError(
              "Couldn't restore the board.",
              new Error(undo.error),
            );
            return;
          }
        });
      });
      // archiveBoard / restoreBoard both expire the boards tag, so the sidebar
      // re-renders in the action response — only the navigation is left to do.
      if (isActive) router.push("/boards");
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Board actions"
            className="text-muted-foreground hover:text-foreground grid shrink-0 place-items-center opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:size-11 pointer-coarse:opacity-100"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem
            onSelect={() => {
              setName(board.name);
              setError(null);
              setRenameOpen(true);
            }}
          >
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={doDuplicate}>Duplicate</DropdownMenuItem>
          {isGuest ? null : (
            <>
              <DropdownMenuSeparator />
              <MoveToFolderMenu
                boardId={board.id}
                folders={folders}
                currentFolderId={currentFolderId}
              />
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              setError(null);
              setDeleteOpen(true);
            }}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename board</DialogTitle>
            <DialogDescription>Give this board a new name.</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submitRename();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`rename-board-${board.id}`}>Board name</Label>
              <Input
                id={`rename-board-${board.id}`}
                aria-label="Board name"
                autoFocus
                value={name}
                disabled={isPending}
                onChange={(e) => setName(e.target.value)}
                {...renameStatus.controlProps}
              />
            </div>
            <FieldStatus field={renameStatus} />
            <DialogFooter>
              <Button
                ref={saveRef}
                type="submit"
                disabled={isPending || !name.trim()}
              >
                {isPending ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Move &ldquo;{board.name}&rdquo; to Trash?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The board and all its items move to Trash. You can restore it from
              Trash.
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
              onClick={(e) => {
                e.preventDefault();
                doDelete();
              }}
              disabled={isPending}
            >
              Move to Trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
