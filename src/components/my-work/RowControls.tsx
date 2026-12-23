"use client";

import { useState } from "react";
import { CalendarDays, Check } from "lucide-react";
import { LazyCalendar, preloadCalendar } from "@/components/ui/lazy-calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { STATUS_SOFT_TEXT } from "@/components/ui/status-pill";
import { addDaysISO } from "@/lib/boards/calendar";
import { isoToLocalDate, localDateToISO } from "@/lib/boards/iso-date";
import { formatDue } from "@/lib/my-work/format";
import { cn } from "@/lib/utils";

/** The part of a row its controls need: shared by Today and the full list. */
export type RowTarget = {
  itemName: string;
  dueDate: string | null;
  /** A write is in flight. */
  pending?: boolean;
};

/** The round "mark done" control of a row. */
export function DoneButton({
  item,
  onDone,
}: {
  item: RowTarget;
  onDone: (el: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Mark done: ${item.itemName}`}
      title="Mark done"
      // Not `disabled`: that would drop the keyboard focus while saving.
      aria-disabled={item.pending || undefined}
      onClick={(e) => {
        if (!item.pending) onDone(e.currentTarget);
      }}
      className="group/done focus-visible:ring-ring -m-1 grid size-7 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 aria-disabled:pointer-events-none pointer-coarse:-m-3 pointer-coarse:size-11"
    >
      <span className="border-border-bright group-hover/done:border-status-green group-hover/done:bg-status-green/15 ease-keystone grid size-[1.125rem] place-items-center rounded-full border transition-[border-color,background-color,transform] duration-200 group-active/done:scale-90">
        <Check
          aria-hidden="true"
          strokeWidth={3}
          className={cn(
            "size-2.5 opacity-0 transition-opacity duration-200 group-hover/done:opacity-100 group-focus-visible/done:opacity-100",
            STATUS_SOFT_TEXT.green,
          )}
        />
      </span>
    </button>
  );
}

/** The due date of a row, with quick picks and a calendar. */
export function DueControl({
  item,
  today,
  overdue,
  onPick,
  onClear,
}: {
  item: RowTarget;
  today: string;
  overdue: boolean;
  onPick: (dueDate: string) => void;
  /** Offers "Clear date" when given. */
  onClear?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pick = (iso: string) => {
    setOpen(false);
    if (iso !== item.dueDate) onPick(iso);
  };
  const selected = item.dueDate ? isoToLocalDate(item.dueDate) : undefined;
  const quick: { label: string; iso: string }[] = [
    { label: "Today", iso: today },
    { label: "Tomorrow", iso: addDaysISO(today, 1) },
    { label: "In a week", iso: addDaysISO(today, 7) },
  ];
  return (
    <Popover
      open={open && !item.pending}
      onOpenChange={(next) => setOpen(next && !item.pending)}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            item.dueDate
              ? `Change due date for ${item.itemName}, now ${formatDue(item.dueDate)}`
              : `Set a due date for ${item.itemName}`
          }
          aria-disabled={item.pending || undefined}
          onPointerEnter={preloadCalendar}
          onFocus={preloadCalendar}
          className={cn(
            "hover:bg-state-hover hover:border-border-hover focus-visible:ring-ring inline-flex h-7 shrink-0 items-center gap-1.5 rounded-sm border border-transparent px-1.5 text-xs tabular-nums transition-colors outline-none focus-visible:ring-2 aria-disabled:pointer-events-none pointer-coarse:h-11 pointer-coarse:px-2.5",
            overdue ? "text-destructive" : "text-muted-foreground",
          )}
        >
          <CalendarDays aria-hidden="true" className="size-3.5 opacity-70" />
          {item.dueDate ? formatDue(item.dueDate) : "Set date"}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Change due date"
        align="end"
        className="max-h-(--radix-popover-content-available-height) w-auto overflow-y-auto p-2"
      >
        <div className="mb-1 flex gap-1 border-b pb-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => pick(q.iso)}
              className="bg-surface-muted hover:border-border-hover focus-visible:ring-ring flex-1 rounded-sm border px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
            >
              {q.label}
            </button>
          ))}
        </div>
        <LazyCalendar
          mode="single"
          autoFocus
          defaultMonth={selected}
          selected={selected}
          onSelect={(picked) => {
            if (picked) pick(localDateToISO(picked));
          }}
        />
        {onClear && item.dueDate ? (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onClear();
            }}
            className="text-muted-foreground hover:text-foreground hover:bg-state-hover focus-visible:ring-ring mt-1 h-8 w-full rounded-sm text-xs font-medium transition-colors outline-none focus-visible:ring-2 pointer-coarse:h-11"
          >
            Clear date
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
