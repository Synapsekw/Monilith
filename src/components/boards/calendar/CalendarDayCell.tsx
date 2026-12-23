"use client";

import { useDroppable } from "@dnd-kit/core";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type DayProps = {
  iso: string;
  className: string;
  children?: ReactNode;
  onDayClick?: (iso: string) => void;
};

/** Viewers get a plain grid cell and no registered drop destination. */
export function CalendarDayCell({ onDayClick, ...props }: DayProps) {
  if (!onDayClick)
    return <div className={props.className}>{props.children}</div>;
  return <EditableDay {...props} onDayClick={onDayClick} />;
}

function EditableDay({
  iso,
  className,
  children,
  onDayClick,
}: DayProps & { onDayClick: (iso: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: iso });
  return (
    <button
      type="button"
      ref={setNodeRef}
      aria-label={`Add item on ${iso}`}
      onClick={() => onDayClick(iso)}
      className={cn(
        className,
        "hover:bg-surface-muted focus-visible:ring-ring cursor-pointer focus-visible:ring-2 focus-visible:ring-inset",
        isOver && "bg-state-selected ring-primary ring-2 ring-inset",
      )}
    >
      {children}
    </button>
  );
}
