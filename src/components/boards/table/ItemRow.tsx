"use client";

import { memo, useState } from "react";
import { ChevronDown, ChevronRight, GripVertical, Plus } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  CreatedAtCell,
  CreatedByCell,
} from "@/components/boards/cells/created";
import type { Column, Item } from "@/lib/boards/queries";
import type { ColumnOption } from "@/lib/validations/boards";
import {
  isDueColumn,
  isOverdue,
  workStatusOf,
  localTodayISO,
} from "@/lib/boards/overdue";
import { cellKey, type CacheCellValue } from "@/lib/boards/cache";
import { isOptimisticId } from "@/lib/boards/optimistic-id";
import { boardHasSubitems } from "@/lib/boards/item-tree";
import {
  intelRowClasses,
  useIntelMatch,
} from "@/lib/boards/intelligence/context";
import { RollupValueCell } from "@/components/boards/RollupValueCell";
import { cn } from "@/lib/utils";
import { useBoardSelection } from "@/stores/board-selection";
import { EditableCell } from "./EditableCell";
import { NameCell } from "./NameCell";
import { RowMenu } from "./RowMenu";
import { RowSelectCheckbox } from "./RowSelectCheckbox";
import {
  ROW_HAIRLINE,
  cellControlsEqual,
  rowCellsEqual,
  type CellControls,
  CELL_CENTER,
} from "./shared";
import { useRowHeight } from "./use-row-height";

type ItemRowProps = {
  item: Item;
  columns: Column[];
  cellMap: Map<string, CacheCellValue["value"]>;
  template: string;
  controls: CellControls;
  /** Whether the bulk-select checkbox is shown (editors only). */
  selectable: boolean;
  subitems: Item[];
  childCount: number;
  isExpanded: boolean;
  /** Stable toggle keyed by item id (callable as onToggleExpand(item.id)) — a
   * stable identity so this memoized row skips re-render when siblings change. */
  onToggleExpand: (id: string) => void;
  autoFocusRename: boolean;
  onRenameSettled: () => void;
  onSubitemAdded?: (id: string) => void;
};

/**
 * Every prop {@link itemRowPropsEqual} inspects, listed once so the comparator
 * and the exhaustiveness assert below can't drift apart. `cellMap` and
 * `controls` are named here but handled specially (see the comparator).
 */
const ITEM_ROW_PROPS = [
  "item",
  "columns",
  "cellMap",
  "template",
  "controls",
  "selectable",
  "subitems",
  "childCount",
  "isExpanded",
  "onToggleExpand",
  "autoFocusRename",
  "onRenameSettled",
  "onSubitemAdded",
] as const satisfies readonly (keyof ItemRowProps)[];

/**
 * Compile-time guard: a prop added to {@link ItemRowProps} but not to
 * {@link ITEM_ROW_PROPS} would be silently ignored by the comparator — a row
 * that renders stale. This makes that a BUILD error naming the missing prop.
 */
type UnhandledItemRowProp = Exclude<
  keyof ItemRowProps,
  (typeof ITEM_ROW_PROPS)[number]
>;
const _itemRowPropsExhaustive: [UnhandledItemRowProp] extends [never]
  ? true
  : UnhandledItemRowProp = true;
void _itemRowPropsExhaustive;

/**
 * Row-scoped props equality.
 *
 * `cellMap` and `controls.cache` are BOARD-wide: a single cell edit (typed by
 * this user or arriving over realtime) replaces both, so default shallow memo
 * reports "changed" for every visible row and the whole grid re-renders. This
 * narrows the comparison to what the row actually renders — its own cells and
 * its subitems' (for the collapsed rollup) — leaving foreign edits to the rows
 * that own them.
 *
 * Invariant: nothing under this row may read `controls.cache.cellValues`; a
 * row's values come from `cellMap`. See CACHE_SLICES in ./shared.
 */
export function itemRowPropsEqual(
  prev: ItemRowProps,
  next: ItemRowProps,
): boolean {
  for (const key of ITEM_ROW_PROPS) {
    if (key === "cellMap" || key === "controls") continue;
    if (!Object.is(prev[key], next[key])) return false;
  }
  if (!cellControlsEqual(prev.controls, next.controls)) return false;
  // Subitem values are this row's business ONLY while it rolls them up (a
  // collapsed parent). Expanded, each subitem is its own memoized row and owns
  // its own values — comparing them here would re-render the parent for a
  // child's edit.
  const rollsUpSubitems = next.childCount > 0 && !next.isExpanded;
  const itemIds = rollsUpSubitems
    ? [next.item.id, ...next.subitems.map((s) => s.id)]
    : [next.item.id];
  return rowCellsEqual(prev.cellMap, next.cellMap, itemIds, next.columns);
}

/** A single top-level item row: optional expand chevron, name, value cells. */
export const ItemRow = memo(function ItemRow({
  item,
  columns,
  cellMap,
  template,
  controls,
  selectable,
  subitems,
  childCount,
  isExpanded,
  onToggleExpand,
  autoFocusRename,
  onRenameSettled,
  onSubitemAdded,
}: ItemRowProps) {
  // Collapsed-parent time rollup needs a "now" for any running child entry, but
  // a bare Date.now() in render violates react-hooks/purity. Snapshot it at mount
  // via a lazy initializer (same idiom as TimeTrackingCell): the Σ of a running
  // child's elapsed time is approximate while collapsed — the live tick happens in
  // the expanded child cell — and it refreshes whenever this (virtualized) row remounts.
  const rowHeight = useRowHeight();
  const [rollupNowMs] = useState(() => Date.now());
  // Viewer-local "today" for the overdue tint, snapshotted at row mount (same
  // purity idiom as rollupNowMs; virtualized rows remount as they scroll).
  const [todayISO] = useState(() => localTodayISO());
  // Keystone selected-row treatment (periwinkle wash + 3px accent bar). Subscribes
  // to just this row's boolean membership, so toggling one row re-renders only the
  // affected (visible) rows — not the whole cache tree. Selection is top-level only.
  const selected = useBoardSelection((s) => s.selectedIds.has(item.id));
  // Intelligence chip: true → 2px tone rule, false → dimmed, null → no chip.
  // Read from a dedicated context whose value only changes when the active
  // set changes, so this memoized row is untouched by unrelated cache edits.
  const intelMatch = useIntelMatch(item.id);
  // Priority cells only: direct-dependent counts. Computed once for the whole
  // board in BoardTableInner and threaded via `controls` (see priority.ts) —
  // not recomputed per visible row.
  const dependentsByItem = controls.dependentsByItem;
  // Completeness for the overdue tint: one lookup of this item's cell in the
  // Work tracking rule's status column (resolved once per table render and threaded
  // via `controls`), instead of a filter+sort of every column and a scan of
  // every cell value on the board — per date cell, per render.
  const statusColumn = controls.workRule.statusColumn;
  const statusValue = statusColumn
    ? (cellMap.get(cellKey(item.id, statusColumn.id)) ?? null)
    : null;
  const workStatus = workStatusOf(statusValue, controls.workRule);
  // The same status as words, for the line under the name on phones.
  const statusOptionId = (statusValue as { optionId?: string | null } | null)
    ?.optionId;
  const statusOption = statusOptionId
    ? (
        statusColumn?.settings as { options?: ColumnOption[] } | null
      )?.options?.find((o) => o.id === statusOptionId)
    : undefined;
  // Temp-row rule (@/lib/boards/optimistic-id): until the server hands back a
  // real id, no id-keyed write may fire. Reorder and delete both are — the
  // server rejects them, the cache rolls back and the user gets a toast for a
  // gesture that looked like it worked.
  const pending = isOptimisticId(item.id);
  // View only: the row is not a sortable (no mouse, touch or keyboard sensor
  // can pick it up) and renders no handle, add-subitem button or row menu.
  const canEdit = controls.canEdit;
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    disabled: pending || !canEdit,
    data: { type: "item", groupId: item.group_id },
  });

  // No row reserves the chevron slot on a board without subitems, so names
  // start further left and still line up with each other.
  const reserveChevron = boardHasSubitems(controls.cache.items);

  // View only: an empty slot the width of the fine-pointer handle, so names
  // keep the column they have for editors (and the subitem thread keeps its
  // geometry). Dropped on coarse pointers, where the handle is a 44px target.
  const dragHandle = !canEdit ? (
    <span
      aria-hidden
      data-drag-slot=""
      className="inline-block h-6 w-4 shrink-0 pointer-coarse:hidden"
    />
  ) : (
    <button
      type="button"
      disabled={pending}
      aria-label={`Reorder ${item.name}`}
      {...attributes}
      {...listeners}
      className="text-muted-foreground hover:text-foreground grid h-6 w-4 shrink-0 cursor-grab touch-none place-items-center rounded opacity-0 transition-opacity group-hover/name:opacity-100 active:cursor-grabbing max-sm:hidden pointer-coarse:size-11 pointer-coarse:opacity-100"
    >
      <GripVertical className="size-3.5" />
    </button>
  );

  const chevron =
    childCount > 0 ? (
      <>
        <button
          type="button"
          aria-label={`${isExpanded ? "Collapse" : "Expand"} ${item.name}`}
          aria-expanded={isExpanded}
          onClick={() => onToggleExpand(item.id)}
          className="text-muted-foreground hover:text-foreground grid size-5 shrink-0 place-items-center rounded"
        >
          {isExpanded ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        <span className="text-muted-foreground ml-1 text-xs">
          ({childCount})
        </span>
      </>
    ) : reserveChevron ? (
      // Spacer: keeps this childless row's name aligned with the parents'.
      <span
        data-chevron-slot=""
        className="inline-block size-5 shrink-0"
        aria-hidden
      />
    ) : null;

  function addSubitem() {
    // Expand FIRST, not in `onSuccess`: the optimistic temp subitem
    // lands at `onMutate`, so `childCount` flips 0→1 immediately. A
    // parent still collapsed at that moment swaps its own cells for
    // RollupValueCells over a value-less temp row — its values visibly
    // blank out and come back one round-trip later.
    if (!isExpanded) onToggleExpand(item.id);
    controls.addSubitem(item.id, "New subitem", {
      // Enter rename mode on the real row once the server answers.
      onSuccess: (id) => onSubitemAdded?.(id),
    });
  }

  const trailing = !canEdit ? null : (
    <>
      {childCount === 0 && (
        <button
          type="button"
          aria-label={`Add subitem to ${item.name}`}
          onClick={addSubitem}
          className="text-muted-foreground hover:text-foreground grid size-6 shrink-0 place-items-center rounded-md opacity-0 transition-opacity group-hover/name:opacity-100 group-data-[peek=true]/name:opacity-100 focus-visible:opacity-100 max-sm:hidden pointer-coarse:size-11 pointer-coarse:opacity-100"
        >
          <Plus className="size-3.5" />
        </button>
      )}
      <RowMenu
        label={item.name}
        hasChildren={childCount > 0}
        disabled={pending}
        onAddSubitem={childCount === 0 ? addSubitem : undefined}
        onDelete={() => controls.deleteItem(item.id)}
      />
    </>
  );

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "ease-keystone grid w-full transition-colors",
        ROW_HAIRLINE,
        selected ? "bg-primary/[0.08]" : "hover:bg-state-hover",
        isDragging && "shadow-drag relative z-10",
        intelRowClasses(intelMatch),
      )}
      data-intel-rule="cell"
      data-selected={selected || undefined}
      style={{
        height: rowHeight.item,
        gridTemplateColumns: template,
        transform: CSS.Translate.toString(transform),
        transition,
      }}
    >
      <NameCell
        item={item}
        controls={controls}
        selected={selected}
        intelMatch={intelMatch}
        peekDisabled={isDragging}
        statusLabel={statusOption?.label}
        statusColor={statusOption?.color}
        leading={
          <>
            {dragHandle}
            {selectable && (
              <RowSelectCheckbox itemId={item.id} name={item.name} />
            )}
            {chevron}
          </>
        }
        trailing={trailing}
        autoFocusRename={autoFocusRename}
        onRenameSettled={onRenameSettled}
      />
      {columns.map((col) => {
        const value = cellMap.get(cellKey(item.id, col.id)) ?? null;
        const overdue =
          isDueColumn(controls.workRule, col.id) &&
          isOverdue(value, todayISO) &&
          workStatus !== "done";
        if (childCount > 0 && !isExpanded) {
          return (
            <RollupValueCell
              key={col.id}
              col={col}
              items={subitems}
              cellMap={cellMap}
              cache={controls.cache}
              nowMs={rollupNowMs}
              parent={{
                value,
                workRule: controls.workRule,
                overdue,
                name: item.name,
                expand:
                  canEdit && col.kind === "percent"
                    ? () => onToggleExpand(item.id)
                    : undefined,
              }}
            />
          );
        }
        return (
          <EditableCell
            key={col.id}
            item={item}
            column={col}
            value={value}
            controls={controls}
            workStatus={workStatus}
            overdue={overdue}
            dependents={
              col.kind === "priority"
                ? (dependentsByItem.get(item.id) ?? 0)
                : undefined
            }
          />
        );
      })}
      {/* Virtual created-by / created-at trailing cells */}
      {(() => {
        const creator = controls.members.find(
          (m) => m.userId === item.created_by,
        );
        return (
          <>
            {/* Read-only system columns — dimmed (via the cell renderers) to
                signal they can't be edited. Created-by shows the member avatar
                (from the cached board payload — first paint, no fetch). */}
            <div
              className={`flex h-full min-w-0 items-center px-2 ${CELL_CENTER}`}
            >
              <CreatedByCell
                name={creator?.fullName ?? creator?.email ?? null}
                avatarUrl={creator?.avatarUrl ?? null}
                mono={creator?.mono}
              />
            </div>
            <div
              className={`flex h-full min-w-0 items-center px-2 ${CELL_CENTER}`}
            >
              <CreatedAtCell iso={item.created_at} />
            </div>
          </>
        );
      })()}
      <div aria-hidden /> {/* add-column track spacer */}
    </div>
  );
}, itemRowPropsEqual);
