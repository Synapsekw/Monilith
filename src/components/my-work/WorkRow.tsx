"use client";

import { useState } from "react";
import Link from "next/link";
import { ColorChip } from "@/components/ui/color-chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDue } from "@/lib/my-work/format";
import type { WorkBoard, WorkRow as Row } from "@/lib/my-work/view";
import type { ColumnOption } from "@/lib/validations/boards";
import { cn } from "@/lib/utils";
import { DoneButton, DueControl } from "./RowControls";

/** Fallback for a stored status without a colour. */
const NO_COLOR = "#8a8a94";

function StatusControl({
  row,
  pending,
  options,
  onPick,
}: {
  row: Row;
  pending: boolean;
  options: ColumnOption[];
  onPick: (option: ColumnOption) => void;
}) {
  const label = row.status?.label;
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu
      open={open && !pending}
      onOpenChange={(next) => setOpen(next && !pending)}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-disabled={pending || undefined}
          aria-label={
            label
              ? `Change status of ${row.name}, now ${label}`
              : `Set a status for ${row.name}`
          }
          className="focus-visible:ring-ring inline-flex max-w-40 items-center rounded-sm transition-[filter] outline-none hover:brightness-110 focus-visible:ring-2 aria-disabled:pointer-events-none pointer-coarse:min-h-11"
        >
          {row.status ? (
            <ColorChip color={row.status.color || NO_COLOR}>
              <span className="truncate">{row.status.label}</span>
            </ColorChip>
          ) : (
            <span className="text-muted-foreground hover:border-border-hover rounded-sm border px-2 py-0.5 text-xs">
              Set status
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-80 w-auto max-w-72 min-w-44"
      >
        <DropdownMenuRadioGroup
          value={row.statusOptionId ?? ""}
          onValueChange={(id) => {
            // Closed here: a pick starts the save, which hides the menu before
            // it can report its own closing, and it would open again after.
            setOpen(false);
            const option = options.find((o) => o.id === id);
            if (option && id !== row.statusOptionId) onPick(option);
          }}
        >
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.id} value={o.id}>
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: o.color }}
              />
              <span className="truncate">{o.label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type WorkRowHandlers = {
  onDone: (row: Row, el: HTMLElement) => void;
  onStatus: (row: Row, option: ColumnOption) => void;
  onDue: (row: Row, dueDate: string | null) => void;
};

/** One item in "All my work". The whole row opens it on its board. */
export function WorkRow({
  row,
  board,
  today,
  pending,
  onDone,
  onStatus,
  onDue,
}: {
  row: Row;
  board: WorkBoard | undefined;
  today: string;
  pending: boolean;
} & WorkRowHandlers) {
  const canEdit = board?.canEdit ?? false;
  const overdue = row.dueDate !== null && row.dueDate < today;
  const target = { itemName: row.name, dueDate: row.dueDate, pending };
  const place = [
    row.boardName,
    row.groupName,
    row.isSubItem
      ? row.parentName
        ? `sub-item of ${row.parentName}`
        : "sub-item"
      : null,
  ].filter(Boolean);
  return (
    <li
      aria-busy={pending || undefined}
      className={cn(
        "hover:bg-state-hover focus-within:bg-state-hover relative grid grid-cols-[1.25rem_minmax(0,1fr)] items-center gap-x-3 py-2 pr-2.5 pl-3.5 transition-[background-color,opacity] sm:grid-cols-[1.25rem_minmax(0,1fr)_auto] sm:pl-4.5",
        pending && "opacity-60",
      )}
    >
      {canEdit && board?.hasStatus ? (
        <span className="relative z-10">
          <DoneButton item={target} onDone={(el) => onDone(row, el)} />
        </span>
      ) : (
        <span
          aria-hidden
          className="bg-border-bright mx-auto size-1.5 rounded-full"
        />
      )}
      <div className="min-w-0 py-0.5">
        <Link
          href={`/boards/${row.boardId}?item=${row.itemId}`}
          prefetch={false}
          className="focus-visible:ring-ring block truncate rounded-sm text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:ring-2"
        >
          {row.name || "Untitled item"}
        </Link>
        <p className="text-muted-foreground truncate text-xs">
          {place.join(" · ")}
        </p>
      </div>
      <div className="relative z-10 col-start-2 mt-1 flex w-fit items-center gap-1.5 empty:hidden sm:col-start-3 sm:mt-0">
        {canEdit && board?.hasStatus && board.options.length > 0 ? (
          <StatusControl
            row={row}
            pending={pending}
            options={board.options}
            onPick={(o) => onStatus(row, o)}
          />
        ) : row.status ? (
          <ColorChip
            color={row.status.color || NO_COLOR}
            className="max-w-40 shrink-0"
          >
            <span className="truncate">{row.status.label}</span>
          </ColorChip>
        ) : null}
        {canEdit && board?.hasDue ? (
          <DueControl
            item={target}
            today={today}
            overdue={overdue}
            onPick={(iso) => onDue(row, iso)}
            onClear={() => onDue(row, null)}
          />
        ) : row.dueDate ? (
          <span
            className={cn(
              "shrink-0 px-1.5 text-xs tabular-nums",
              overdue ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {formatDue(row.dueDate)}
          </span>
        ) : null}
      </div>
    </li>
  );
}
