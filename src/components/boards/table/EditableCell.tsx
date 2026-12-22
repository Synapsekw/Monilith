"use client";

import { memo, useRef } from "react";
import type { Column, Item } from "@/lib/boards/queries";
import type { ColumnKind, ColumnOption } from "@/lib/validations/boards";
import { CellRenderer } from "@/components/boards/cells";
import { FlashHighlight } from "@/components/boards/presence/FlashHighlight";
import { PresenceRing } from "@/components/boards/presence/PresenceRing";
import { presenceTarget } from "@/lib/boards/presence-target";
import { usePresenceFocus } from "@/lib/boards/use-presence-focus";
import { FilesCell } from "@/components/boards/cells/FilesCell";
import { TimeTrackingCell } from "@/components/boards/cells/TimeTrackingCell";
import { RelationCell } from "@/components/boards/cells/RelationCell";
import { MirrorCell } from "@/components/boards/cells/MirrorCell";
import {
  mirrorValuesForCell,
  mirrorTargetColumnFor,
} from "@/lib/boards/mirror";
import { listRelationCandidates } from "@/lib/boards/relation-candidates";
import { type RelationLink } from "@/lib/boards/relations";
import {
  CellEditor,
  commitKeepsEditorOpen,
} from "@/components/boards/cells/editors";
import { isOptimisticId } from "@/lib/boards/optimistic-id";
import {
  filesForCell,
  timeEntriesForCell,
  relationLinksForCell,
  type CacheCellValue,
} from "@/lib/boards/cache";
import { isStatusValueComplete, type WorkStatus } from "@/lib/boards/overdue";
import { fixedPercent } from "@/lib/boards/rollup";
import { celebrateStatusEdit } from "@/components/ui/done-burst";
import { useIsCellEditing } from "./editing-store";
import {
  CELL_CENTER,
  CELL_START,
  type CellSurface,
  type EditableCellControls,
} from "./shared";

type Settings = Record<string, unknown> & { options?: ColumnOption[] };

function statusOptionId(value: unknown): string | null {
  return typeof value === "object" && value !== null
    ? ((value as { optionId?: string | null }).optionId ?? null)
    : null;
}

/** Re-picking the option a status already holds is not a change. */
function statusOptionChanged(prev: unknown, next: unknown): boolean {
  return statusOptionId(prev) !== statusOptionId(next);
}

/**
 * One configurable-column cell. Resting state renders the read-only
 * `CellRenderer` wrapped in a click/Enter-to-edit affordance; when active it
 * swaps to the kind's `CellEditor`. Commits write through `setCell`
 * (optimistically); an explicit clear (Status "Clear", emptied number/date,
 * empty multi-select) routes through `clearCellValue`, which deletes the row.
 *
 * View only (`controls.canEdit === false`): the cell renders its value and
 * nothing that writes — no edit activation, no editor, no upload, timer or
 * relation picker. It is not inert: links, linked-item chips and file previews
 * still open, the cell stays in the tab order and its text can be selected.
 *
 * Also rendered by the item panel's Fields section (`surface="panel"`,
 * `align="start"`): same controls, same writes, its own edit-mode key.
 */
export const EditableCell = memo(function EditableCell({
  item,
  column,
  value: storedValue,
  controls,
  workStatus = null,
  overdue = false,
  dependents,
  surface,
  align = "center",
}: {
  item: Item;
  column: Column;
  value: CacheCellValue["value"];
  controls: EditableCellControls;
  /** Resolved from the board's Work tracking status column. */
  workStatus?: WorkStatus;
  /** Date cells only: past-due + incomplete (see @/lib/boards/overdue). */
  overdue?: boolean;
  /** Priority cells only: direct dependents of the item — see @/lib/boards/priority. */
  dependents?: number;
  /** Absent in the table. `"panel"` keys edit mode to the item panel's copy. */
  surface?: CellSurface;
  /** Value alignment: centered in the table grid, start in the panel list. */
  align?: "center" | "start";
}) {
  const { setEditing, setCell, clearCellValue, members } = controls;
  const percent =
    column.kind === "percent"
      ? fixedPercent(workStatus, item.parent_id != null)
      : null;
  const readOnly = !controls.canEdit || percent !== null;
  // Show a clickable starting point on open rows. The editor still gets the
  // original blank so opening and dismissing it cannot write a synthetic zero.
  const value =
    percent !== null
      ? { percent }
      : column.kind === "percent" &&
          workStatus === "open" &&
          storedValue == null
        ? { percent: 0 }
        : storedValue;
  // Per-cell subscription (see ./editing-store): the ~300 cells that are NOT
  // being edited select a stable `false` and never re-render on a click.
  // A viewer's cell is never in edit mode, whatever the store says.
  const isEditing = useIsCellEditing(item.id, column.id, surface) && !readOnly;
  const cellAlign = align === "start" ? CELL_START : CELL_CENTER;
  const startEditing = () =>
    setEditing({ itemId: item.id, columnId: column.id, surface });
  const settings = (column.settings ?? {}) as Settings;
  const accessibleName = `${item.name} ${column.name}`;
  const target = presenceTarget.cell(item.id, column.id);
  // Broadcast the local user's focus on this cell while they're editing it; the
  // hook clears it on blur/unmount. Called unconditionally (once per cell) so it
  // stays valid across the kind-specific early returns below.
  usePresenceFocus({ viewKind: "table", targetId: target }, isEditing);
  // The cell's own box, for the status celebration. A ref and nothing else: no
  // state, no effect. It is only read inside the commit handler below — i.e.
  // on the current user's own edit — so realtime updates, first renders and
  // rows re-mounting in the virtualized window can never replay the animation.
  const cellRef = useRef<HTMLDivElement>(null);

  // Temp-row rule (see @/lib/boards/optimistic-id): a row inserted
  // optimistically carries a client-minted id, so every write keyed by it —
  // a cell upsert included — would target a row the server doesn't have yet.
  // Its cells are therefore READ-ONLY for the one round-trip, dimmed to say so,
  // and turn back on the moment `replaceItemId` swaps in the server row.
  if (isOptimisticId(item.id)) {
    return (
      <div
        aria-label={accessibleName}
        aria-disabled
        className={`flex h-full items-center truncate px-2 opacity-50 ${cellAlign}`}
      >
        <CellRenderer
          kind={column.kind}
          value={value}
          settings={settings}
          members={members}
          overdue={overdue}
          dependents={dependents}
        />
      </div>
    );
  }

  // Files cells are not inline-edited like other kinds: they render a thumbnail
  // strip + upload affordance, and open a lightbox on click. Thumbnails use
  // icons (no signed URLs on load); preview URLs are minted on lightbox open.
  if (column.kind === "files") {
    const files = filesForCell(controls.cache, item.id, column.id);
    return (
      <div className={`flex h-full items-center px-2 ${cellAlign}`}>
        <FilesCell
          files={files}
          previewUrls={controls.filesPreviewUrls ?? {}}
          thumbUrls={controls.filesThumbUrls}
          onOpen={(i) => controls.openFilesLightbox(files, i)}
          // View only: previews open, nothing uploads.
          onUpload={
            readOnly
              ? undefined
              : (f) => controls.uploadColumnFile(item.id, column.id, f)
          }
        />
      </div>
    );
  }

  // Time-tracking cells need the board cache + timer callbacks — special-cased
  // like files; not routed through CellRenderer or the isEditing/inline branch.
  if (column.kind === "time_tracking") {
    const entries = timeEntriesForCell(controls.cache, item.id, column.id);
    const estimate =
      (value as { estimateSeconds?: number } | null)?.estimateSeconds ?? null;
    return (
      <div className={`flex h-full items-center px-2 ${cellAlign}`}>
        <TimeTrackingCell
          entries={entries}
          estimateSeconds={estimate}
          currentUserId={controls.currentUserId}
          readOnly={readOnly}
          onStart={() => controls.startTimer(item.id, column.id)}
          onStop={(id) => controls.stopTimer(id)}
          onAddManual={(date, secs) =>
            controls.addManualEntry(item.id, column.id, date, secs)
          }
          onEdit={(id, date, secs) => controls.editEntry(id, date, secs)}
          onDelete={(id) => controls.deleteEntry(id)}
          onSetEstimate={(secs) =>
            controls.setEstimate(item.id, column.id, secs)
          }
        />
      </div>
    );
  }

  // Relation cells render linked-item chips + an RLS-scoped picker; links live
  // in relation_links (not cell_values), so they're special-cased like files.
  if (column.kind === "relation") {
    const links = relationLinksForCell(controls.cache, item.id, column.id);
    const relSettings = (column.settings ?? {}) as {
      target_board_id?: string;
      allow_multiple?: boolean;
    };
    const targetBoardId = relSettings.target_board_id ?? "";
    return (
      <div className={`flex h-full items-center px-1 ${cellAlign}`}>
        <RelationCell
          links={links}
          allowMultiple={relSettings.allow_multiple ?? true}
          targetBoardId={targetBoardId || undefined}
          // View only: the chips stay links to the linked item; no picker.
          readOnly={readOnly}
          loadCandidates={(search) =>
            targetBoardId
              ? listRelationCandidates(targetBoardId, search)
              : Promise.resolve([])
          }
          onChange={(selection) => {
            // A newly picked item keeps its chip colour without a reload when
            // any other row already links to it (the common case: many rows
            // share one milestone). Otherwise it stays neutral until refresh.
            const knownStatus = (linkedItemId: string) =>
              controls.cache.relationLinks.find(
                (l) => l.linkedItemId === linkedItemId && l.linkedItemStatus,
              )?.linkedItemStatus ?? null;
            const newLinks: RelationLink[] = selection.map((s, i) => ({
              id: `optimistic-${item.id}-${column.id}-${s.linkedItemId}`,
              itemId: item.id,
              columnId: column.id,
              linkedItemId: s.linkedItemId,
              linkedItemName: s.linkedItemName,
              linkedItemStatus: knownStatus(s.linkedItemId),
              position: i,
            }));
            controls.setRelationLinks({
              itemId: item.id,
              columnId: column.id,
              links: newLinks,
            });
          }}
        />
      </div>
    );
  }

  // Mirror cells reflect a target column's value across linked items; they are
  // strictly read-only (no editor) and derive from the mirror cache slices.
  if (column.kind === "mirror") {
    const values = mirrorValuesForCell(controls.cache, item.id, column);
    const target = mirrorTargetColumnFor(controls.cache, column);
    return (
      <div className={`flex h-full items-center px-2 ${cellAlign}`}>
        {target ? (
          <MirrorCell
            values={values}
            targetKind={target.kind as ColumnKind}
            targetSettings={(target.settings ?? {}) as Record<string, unknown>}
          />
        ) : (
          <span className="text-muted-foreground text-sm">—</span>
        )}
      </div>
    );
  }

  if (isEditing) {
    return (
      <div
        ref={cellRef}
        className={`relative flex items-center px-2 ${cellAlign}`}
      >
        <CellEditor
          kind={column.kind}
          value={storedValue}
          settings={settings}
          members={members}
          dependents={dependents}
          columnName={column.name}
          onCommit={(v) => {
            setCell({ itemId: item.id, columnId: column.id, value: v });
            if (column.kind === "status" && statusOptionChanged(value, v)) {
              // "Done" is the board's Work tracking rule, not a second one:
              // the rule's status column holding one of its done options
              // (@/lib/boards/overdue, twin of public.item_facts). Any other
              // status column never completes an item, so it pops without a
              // burst.
              const rule = controls.workRule;
              const becameDone =
                rule.statusColumn?.id === column.id &&
                !isStatusValueComplete(value, rule) &&
                isStatusValueComplete(v, rule);
              celebrateStatusEdit(() => cellRef.current, becameDone);
            }
            // Multi-value kinds (people, multi-select dropdown) commit once
            // per toggle, so closing here would end the selection after one
            // pick. They stay open until the user dismisses them (Escape /
            // outside click). A single-select dropdown closes like Status.
            if (!commitKeepsEditorOpen(column.kind, settings)) setEditing(null);
          }}
          onClear={() => {
            clearCellValue({ itemId: item.id, columnId: column.id });
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
        <PresenceRing target={target} />
        <FlashHighlight target={target} />
      </div>
    );
  }

  // View only: the value, with no edit activation (click, Enter or Space), no
  // pointer cursor and no hover frame. `role="group"` keeps the accessible
  // name valid on a non-interactive box; it stays focusable so the keyboard
  // can still walk the row, and the text is selectable for copy.
  if (readOnly) {
    return (
      <div
        role="group"
        tabIndex={0}
        aria-label={accessibleName}
        title={
          percent === 0
            ? "Change the status to In Progress to enter a percentage"
            : percent === 100
              ? "Completed subitems show 100% until reopened"
              : undefined
        }
        className={`focus-visible:ring-ring relative flex h-full items-center truncate px-2 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset ${cellAlign}`}
      >
        <CellRenderer
          kind={column.kind}
          value={value}
          settings={settings}
          members={members}
          overdue={overdue}
          dependents={dependents}
        />
        <PresenceRing target={target} />
        <FlashHighlight target={target} />
      </div>
    );
  }

  return (
    <div
      ref={cellRef}
      role="button"
      tabIndex={0}
      aria-label={accessibleName}
      onClick={startEditing}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          startEditing();
        }
      }}
      className={`focus-visible:ring-ring hover:after:border-border-bright hover:after:bg-state-hover relative flex h-full cursor-pointer items-center truncate px-2 transition-colors after:pointer-events-none after:absolute after:inset-1 after:rounded-md after:border after:border-transparent after:transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset ${cellAlign}`}
    >
      <CellRenderer
        kind={column.kind}
        value={value}
        settings={settings}
        members={members}
        overdue={overdue}
        dependents={dependents}
      />
      <PresenceRing target={target} />
      <FlashHighlight target={target} />
    </div>
  );
});
