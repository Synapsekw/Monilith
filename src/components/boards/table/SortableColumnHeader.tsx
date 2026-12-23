"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Column } from "@/lib/boards/queries";
import { COLUMN_FIT_COARSE_MIN } from "@/lib/boards/fit-column-width";
import { ColumnHeader } from "@/components/boards/ColumnHeader";
import { resolveColumnWidth, type ColumnHeaderControls } from "./shared";

/** Owns useSortable for one data-column header so ColumnHeader stays
 *  presentational. Translate-only transform (gotcha-20: grid tracks have
 *  differing widths — never stretch). */
export function SortableColumnHeader({
  column,
  col,
  onMoveLeft,
  onMoveRight,
}: {
  column: Column;
  col: ColumnHeaderControls;
  onMoveLeft: (() => void) | null;
  onMoveRight: (() => void) | null;
}) {
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
    // View only: not sortable — no mouse, touch or keyboard sensor picks it up.
  } = useSortable({ id: column.id, disabled: !col.canEdit });
  function setLiveWidth(width?: number) {
    col.setLiveWidths((current) => {
      if (current[column.id] === width) return current;
      const next = { ...current };
      if (width === undefined) delete next[column.id];
      else next[column.id] = width;
      return next;
    });
  }

  return (
    <ColumnHeader
      column={column}
      canEdit={col.canEdit}
      width={resolveColumnWidth(
        column,
        col.liveWidths,
        col.autoFitWidths,
        col.coarse,
      )}
      minWidth={col.coarse ? COLUMN_FIT_COARSE_MIN : undefined}
      onRename={(n) => col.renameColumn(column.id, n)}
      onDelete={() => col.deleteColumn(column.id)}
      onResize={setLiveWidth}
      onResizeCancel={() => setLiveWidth(col.liveWidths[column.id])}
      // View only: the live width above holds for the session; nothing saves.
      onResizeEnd={(w) => {
        if (col.canEdit) col.resizeColumn(column.id, w);
      }}
      onAutoFit={() => {
        // Drop the live width too. It is set during a drag and never cleared
        // afterwards, so it would keep masking the (now null) saved width.
        setLiveWidth();
        if (col.canEdit) col.resizeColumn(column.id, null);
      }}
      onEditOptions={() => col.onEditOptions(column)}
      onEditCurrency={() => col.onEditCurrency(column)}
      onSmartFill={() => col.onSmartFill(column)}
      reorder={{
        setNodeRef,
        style: {
          transform: CSS.Translate.toString(transform),
          transition,
        },
        isDragging,
        handleAttributes: attributes,
        handleListeners: listeners,
        onMoveLeft,
        onMoveRight,
      }}
    />
  );
}
