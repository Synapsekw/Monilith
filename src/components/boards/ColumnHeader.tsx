"use client";

import { useState } from "react";
import { GripVertical, MoreHorizontal } from "lucide-react";
import type {
  DraggableAttributes,
  DraggableSyntheticListeners,
} from "@dnd-kit/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kicker } from "@/components/ui/kicker";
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
import { Input } from "@/components/ui/input";
import type { CacheColumn } from "@/lib/boards/cache";
import { COLUMN_KIND_META } from "@/lib/boards/column-kinds";
import { ColumnResizeHandle } from "./table/NameResizeHandle";
import { cn } from "@/lib/utils";

/**
 * Drag/reorder wiring passed down by the owning sortable wrapper (the header
 * itself stays presentational). `onMoveLeft`/`onMoveRight` are the menu-based
 * keyboard path; null = disabled at that edge.
 */
export type ColumnReorder = {
  setNodeRef: (el: HTMLDivElement | null) => void;
  style: React.CSSProperties; // translate-only transform + transition
  isDragging: boolean;
  handleAttributes: DraggableAttributes;
  handleListeners: DraggableSyntheticListeners;
  onMoveLeft: (() => void) | null; // null = disabled (first data column)
  onMoveRight: (() => void) | null; // null = disabled (last data column)
};

export function ColumnHeader({
  column,
  width,
  onRename,
  onDelete,
  onResize,
  onResizeEnd,
  onResizeCancel,
  minWidth,
  onEditOptions,
  onEditCurrency,
  onSmartFill,
  onAutoFit,
  reorder,
  canEdit = true,
}: {
  column: CacheColumn;
  width: number;
  onRename: (name: string) => void;
  onDelete: () => void;
  onResize: (width: number) => void; // live, each drag move (updates liveWidths)
  onResizeCancel?: () => void;
  minWidth?: number;
  onResizeEnd: (width: number) => void; // on release (persists via resizeColumn)
  onEditOptions?: () => void; // open the option editor (status/dropdown only)
  onEditCurrency?: () => void; // open the currency picker (currency kind only)
  onSmartFill?: () => void; // open the Smart Fill dialog (text columns only)
  onAutoFit?: () => void; // double-click the resize handle: clear the saved width
  reorder?: ColumnReorder; // drag + move-left/right affordances (optional)
  /** False for view-only access: no drag handle and no column menu (rename,
   *  move, labels, currency, smart fill, delete). The resize handle stays —
   *  the caller decides whether a resize is saved. */
  canEdit?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState(column.name);

  function commitRename() {
    const v = draft.trim();
    if (v && v !== column.name) onRename(v);
    setEditing(false);
  }

  return (
    <div
      ref={reorder?.setNodeRef}
      style={reorder?.style}
      className={cn(
        // px-6 = the 24px HEADER_CHROME reserves on each side of the label
        // (fit-column-width.ts): 4px inset + 16px control + 4px gap. The grip
        // and menu are absolutely pinned inside it and only show on hover or
        // focus, so at rest a narrow column gives that room to its name. Both
        // sides change together: the label stays centered and does not move. Coarse pointers keep the in-flow grip, label, menu.
        "group/col relative flex h-full min-w-0 items-center justify-center px-1.5 group-hover/col:px-6 focus-within:px-6 pointer-coarse:justify-start pointer-coarse:gap-1 pointer-coarse:px-6",
        reorder?.isDragging && "bg-surface shadow-drag z-auto",
      )}
    >
      {editing && canEdit ? (
        <Input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") setEditing(false);
          }}
          className="h-6 px-1 text-xs"
          aria-label="Column name"
        />
      ) : (
        <>
          {reorder && canEdit && (
            <button
              type="button"
              aria-label={`Reorder ${column.name} column`}
              {...reorder.handleAttributes}
              {...(reorder.handleListeners ?? {})}
              className="text-muted-foreground hover:text-foreground absolute top-1/2 left-0.5 grid h-6 w-4 -translate-y-1/2 cursor-grab touch-none place-items-center rounded opacity-0 transition-opacity group-hover/col:opacity-100 active:cursor-grabbing pointer-coarse:static pointer-coarse:size-11 pointer-coarse:shrink-0 pointer-coarse:translate-y-0 pointer-coarse:opacity-100"
            >
              <GripVertical className="size-3.5" />
            </button>
          )}
          <Kicker
            size="xs"
            title={column.name}
            className="min-w-0 truncate text-center opacity-[0.74] transition-opacity group-hover/col:opacity-100"
          >
            {column.name}
          </Kicker>
          {canEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label={`${column.name} column menu`}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1 grid -translate-y-1/2 place-items-center opacity-0 transition-opacity group-hover/col:opacity-100 pointer-coarse:static pointer-coarse:ml-auto pointer-coarse:size-11 pointer-coarse:shrink-0 pointer-coarse:translate-y-0 pointer-coarse:opacity-100"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {reorder && (
                  <>
                    <DropdownMenuItem
                      disabled={!reorder.onMoveLeft}
                      onSelect={() => reorder.onMoveLeft?.()}
                    >
                      Move left
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!reorder.onMoveRight}
                      onSelect={() => reorder.onMoveRight?.()}
                    >
                      Move right
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                {onAutoFit && (
                  <DropdownMenuItem onSelect={() => onAutoFit()}>
                    Auto-fit column
                  </DropdownMenuItem>
                )}
                {COLUMN_KIND_META[column.kind]?.hasOptions && onEditOptions && (
                  <DropdownMenuItem onSelect={() => onEditOptions()}>
                    Edit labels
                  </DropdownMenuItem>
                )}
                {column.kind === "text" && onSmartFill && (
                  <DropdownMenuItem onSelect={() => onSmartFill()}>
                    Smart fill…
                  </DropdownMenuItem>
                )}
                {column.kind === "currency" && onEditCurrency && (
                  <DropdownMenuItem onSelect={() => onEditCurrency()}>
                    Change currency
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onSelect={() => {
                    setDraft(column.name);
                    setEditing(true);
                  }}
                >
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-destructive"
                  onSelect={() => setConfirming(true)}
                >
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>
      )}

      <ColumnResizeHandle
        width={width}
        min={minWidth}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
        onResizeCancel={onResizeCancel}
        onAutoFit={onAutoFit}
        label={`Resize ${column.name}`}
      />

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{column.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the column and all of its data on this
              board. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              onClick={onDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
