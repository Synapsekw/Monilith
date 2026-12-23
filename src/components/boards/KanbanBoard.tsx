"use client";

import { UpdateIndicator } from "@/components/boards/UpdateIndicator";
import { memo, useState, useTransition, useMemo, useRef } from "react";
import { toast } from "sonner";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  DndContext,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useTouchAwareSensors } from "@/lib/dnd/sensors";
import { QuickAddButton } from "@/components/boards/QuickAddButton";

import { cn } from "@/lib/utils";
import { ColorChip } from "@/components/ui/color-chip";
import { Kicker } from "@/components/ui/kicker";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import {
  selectCardColumns,
  isCardCellEmpty,
  type CardColumns,
} from "@/lib/boards/kanban-card";
import { buildDependentsCountMap } from "@/lib/boards/priority";
import type { BoardPayload } from "@/lib/boards/queries";
import { isOptimisticId } from "@/lib/boards/optimistic-id";
import type {
  CacheCellValue,
  CacheColumn,
  CacheItem,
} from "@/lib/boards/cache";
import type { Json } from "@/types/database.types";
import { useBoardCache } from "@/lib/boards/use-board-cache";
import { useBoardMutations } from "@/lib/boards/use-board-mutations";
import { useBoardFilterSort } from "@/lib/boards/use-board-filter-sort";
import {
  intelRowClasses,
  useIntelItemIds,
  useIntelMatch,
} from "@/lib/boards/intelligence/context";
import { narrowItemsToSignal } from "@/lib/boards/intelligence/signals";
import {
  buildItemPredicate,
  buildItemComparator,
} from "@/lib/boards/board-filter";
import { resolveKanbanGroupColumn } from "@/lib/boards/views";
import {
  buildKanbanColumns,
  NO_STATUS_ID,
  type KanbanColumn,
} from "@/lib/boards/kanban";
import { buildCellMap, cellKey } from "@/lib/boards/cache";
import { withRelationText } from "@/lib/boards/relations";
import { updateBoardView } from "@/lib/boards/view-actions";
import { BoardHeader } from "@/components/boards/BoardHeader";
import type { BoardAccess, HeaderGrant } from "@/components/boards/BoardHeader";
import { CellRenderer } from "@/components/boards/cells";
import type { EditorMember } from "@/components/boards/cells/editors";
import { NO_GRANTS, NO_MEMBERS } from "@/components/boards/empty-props";
import { presenceTarget } from "@/lib/boards/presence-target";
import { usePresenceFocus } from "@/lib/boards/use-presence-focus";
import { PresenceRing } from "@/components/boards/presence/PresenceRing";
import { Select } from "@/components/ui/select";

/**
 * Initial per-slot height estimate for virtualizing Kanban card lists. Cards
 * are variable height (1–2 line title + optional pill row + optional meta
 * footer), so this is only a seed — `measureElement` corrects each slot to its
 * real height once mounted, which keeps absolutely-positioned cards from
 * overlapping. Breakdown of a typical card: p-3 padding (24 px) + two-line
 * title (~38 px) + meta footer (~22 px) + pb-2 gap (8 px) ≈ 92 px.
 */
const CARD_HEIGHT = 92;

type Settings = Record<string, unknown>;

/** Mutation handlers shared between drop wiring and per-column quick-add. */
type SetCell = (vars: {
  itemId: string;
  columnId: string;
  value: unknown;
}) => void;
type ClearCell = (vars: { itemId: string; columnId: string }) => void;

/**
 * Pure drop handler — the part of the DnD interaction worth testing (dnd-kit
 * drag is impractical to drive in jsdom, so the wiring around this stays thin).
 * Same-column drops are no-ops; dropping on the No-status column clears the
 * status cell; dropping on an option column writes `{ optionId }`.
 */
export function onCardDropped(
  itemId: string,
  fromColId: string,
  toCol: { id: string; optionId: string | null },
  groupColumnId: string,
  setCell: SetCell,
  clearCellValue: ClearCell,
) {
  // Temp-row rule (@/lib/boards/optimistic-id): the card's id is not on the
  // server yet, so the status write would 404, roll back and toast — for a drag
  // that looked like it landed.
  if (isOptimisticId(itemId)) return;
  if (fromColId === toCol.id) return;
  if (toCol.optionId === null) {
    clearCellValue({ itemId, columnId: groupColumnId });
  } else {
    setCell({
      itemId,
      columnId: groupColumnId,
      value: { optionId: toCol.optionId },
    });
  }
}

/** Shape stashed on a draggable card so onDragEnd can resolve the source. */
type CardDragData = { itemId: string; fromColId: string };

// Memoized for the same reason as BoardTable: it re-renders on real cache
// changes via its own useBoardCache subscription, so it can safely skip the
// parent (BoardViews) re-renders driven by presence heartbeats.
export const KanbanBoard = memo(KanbanBoardInner);

function KanbanBoardInner({
  payload,
  selectedViewId,
  members = NO_MEMBERS,
  currentUserId = "",
  access = "owner",
  grants = NO_GRANTS,
}: {
  payload: BoardPayload;
  // Org member directory, threaded down to each card's read-only People
  // summary so it renders resolved assignee names (full name → email), with a
  // count-fallback when the directory is empty — matching the Table cell.
  members?: EditorMember[];
  /** Signed-in user id — powers the toolbar's "My items" people quick-filter. */
  currentUserId?: string;
  selectedViewId: string;
  access?: BoardAccess;
  grants?: HeaderGrant[];
}) {
  // Hydrate the shared ["board", boardId] cache + realtime exactly like
  // BoardTable so optimistic + realtime patches re-render this view too.
  const { data: cache } = useBoardCache(payload.board.id, payload);
  const { setCell, clearCellValue, addItem } = useBoardMutations(
    payload.board.id,
    currentUserId,
  );

  // The view config carries the persisted grouping column. We hold a local
  // override so switching "Group by" regroups instantly — `buildKanbanColumns`
  // is memoized over the in-memory cache — without a `router.refresh()` that
  // would refetch the whole board. The server write runs in the background.
  const selectedView = payload.views.find((v) => v.id === selectedViewId);
  const serverConfig = (selectedView?.config ?? null) as {
    group_column_id?: string | null;
  } | null;
  const serverGroupColumnId = serverConfig?.group_column_id ?? null;

  const [groupColumnOverride, setGroupColumnOverride] = useState<string | null>(
    serverGroupColumnId,
  );
  // Reconcile if the server prop changes under us (adjust-state-during-render
  // pattern): adopt the new server value and drop the stale override.
  const [syncedServerGroupId, setSyncedServerGroupId] =
    useState(serverGroupColumnId);
  if (serverGroupColumnId !== syncedServerGroupId) {
    setSyncedServerGroupId(serverGroupColumnId);
    setGroupColumnOverride(serverGroupColumnId);
  }

  const [, startTransition] = useTransition();
  // The board's one edit bit (direct board grant or folder grant). View only:
  // cards do not drag, there is no inline add, and "Group by" regroups for the
  // session without saving the view config.
  const canEdit = access !== "viewer";

  const groupColumn = resolveKanbanGroupColumn(cache.columns, {
    group_column_id: groupColumnOverride,
  });

  const sensors = useTouchAwareSensors();

  // Status columns available to group by (drives the picker).
  const statusColumns = cache.columns.filter((c) => c.kind === "status");

  const cellMap = useMemo(
    () => buildCellMap(cache.cellValues),
    [cache.cellValues],
  );

  // Filter / sort / quick-search state — read from the URL, applied to the
  // already-loaded cache in memory (0 server round-trips; AGENTS.md invariants).
  // Cards are filtered before bucketing and sorted within each lane; lane order
  // (the status options) is unaffected. Memoized so 5k cards aren't re-scanned
  // per keystroke or on unrelated re-renders.
  const filter = useBoardFilterSort();
  const intelItemIds = useIntelItemIds();
  // Relation links live outside `cellValues`; overlay each relation cell's
  // linked item names as text so filter / sort / search can read them.
  const filterCellMap = useMemo(
    () => withRelationText(cellMap, cache.relationLinks),
    [cellMap, cache.relationLinks],
  );
  const filteredItems = useMemo(() => {
    const predicate = buildItemPredicate(filter.state, {
      columns: cache.columns,
      cellMap: filterCellMap,
    });
    const comparator = buildItemComparator(filter.state, {
      columns: cache.columns,
      cellMap: filterCellMap,
    });
    let next = narrowItemsToSignal(cache.items, intelItemIds).filter(predicate);
    if (comparator) next = [...next].sort(comparator);
    return next;
  }, [filter.state, cache.columns, cache.items, filterCellMap, intelItemIds]);

  // These memos must be unconditional (above the early return) to keep hook
  // order stable. When groupColumn is null, kanbanColumns is an empty array
  // and neither it nor cellMap is rendered.
  const kanbanColumns = useMemo(
    () =>
      groupColumn
        ? buildKanbanColumns(
            { items: filteredItems, cellValues: cache.cellValues },
            groupColumn,
          )
        : [],
    [filteredItems, cache.cellValues, groupColumn],
  );

  // Columns surfaced read-only on each card, split into a status/label pill row
  // and a quiet meta footer (date · people · percent · number). The grouping
  // column is excluded — the lane already represents it.
  const cardColumns = useMemo(
    () => selectCardColumns(cache.columns, groupColumn?.id ?? ""),
    [cache.columns, groupColumn?.id],
  );

  // Priority pills only: direct-dependent counts derived once per dependency
  // change (O(E) — see @/lib/boards/priority); cards read O(1) lookups.
  const dependentsByItem = useMemo(
    () => buildDependentsCountMap(cache.dependencies ?? []),
    [cache.dependencies],
  );

  if (!groupColumn) {
    return (
      <div className="flex h-full flex-col">
        <BoardHeader
          boardId={cache.board.id}
          boardName={cache.board.name}
          board={cache.board}
          truncation={cache.truncation}
          views={payload.views}
          selectedViewId={selectedViewId}
          columns={cache.columns}
          members={members}
          groups={cache.groups.map((g) => ({ id: g.id, name: g.name }))}
          access={access}
          grants={grants}
          currentUserId={currentUserId}
          filterable
        />
        <div className="flex flex-1 items-center justify-center p-8">
          <p className="text-muted-foreground text-sm">
            Add a Status column to use the Kanban view.
          </p>
        </div>
      </div>
    );
  }

  // An empty lane next to full ones folds to a strip. With no cards at all
  // there is nothing to make room for, so every lane stays open.
  const hasCards = kanbanColumns.some((c) => c.cards.length > 0);

  // Cards land in the first group (No-status); the user drags to set status.
  const firstGroupId = cache.groups[0]?.id;

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!canEdit || !over || !groupColumn) return;
    const data = active.data.current as CardDragData | undefined;
    if (!data) return;
    const toCol = kanbanColumns.find((c) => c.id === over.id);
    if (!toCol) return;
    onCardDropped(
      data.itemId,
      data.fromColId,
      toCol,
      groupColumn.id,
      setCell,
      clearCellValue,
    );
  }

  function handleGroupColumnChange(columnId: string) {
    const previous = groupColumnOverride;
    // Apply immediately so the memoized regroup happens this render — no refetch.
    setGroupColumnOverride(columnId);
    // View only: the regroup is local. The view config is a board write.
    if (!canEdit) return;
    // Persist in the background; on failure revert the override + surface it.
    startTransition(async () => {
      const res = await updateBoardView({
        viewId: selectedViewId,
        config: { group_column_id: columnId },
      });
      if (!res.ok) {
        setGroupColumnOverride(previous);
        toast.error("Couldn't change the grouping — your change was undone.", {
          description: res.error,
        });
      }
    });
  }

  return (
    <div className="flex h-full flex-col">
      <BoardHeader
        boardId={cache.board.id}
        boardName={cache.board.name}
        board={cache.board}
        truncation={cache.truncation}
        views={payload.views}
        selectedViewId={selectedViewId}
        columns={cache.columns}
        members={members}
        groups={cache.groups.map((g) => ({ id: g.id, name: g.name }))}
        access={access}
        grants={grants}
        currentUserId={currentUserId}
        filterable
      />

      {/* Grouping-column picker — native select keeps it dependency-light. */}
      <div className="flex items-center gap-2 border-b px-6 py-2">
        <label
          htmlFor="kanban-group-column"
          className="text-muted-foreground text-xs font-medium"
        >
          Group by
        </label>
        <Select
          id="kanban-group-column"
          value={groupColumn.id}
          onChange={(e) => handleGroupColumnChange(e.target.value)}
        >
          {statusColumns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>

      <DndContext
        id={`kanban-${selectedViewId}`}
        sensors={sensors}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-1 gap-4 overflow-x-auto p-4">
          {kanbanColumns.map((col) => (
            <KanbanColumnView
              key={col.id}
              foldWhenEmpty={hasCards}
              column={col}
              cellMap={cellMap}
              cardColumns={cardColumns}
              members={members}
              firstGroupId={firstGroupId}
              groupColumnId={groupColumn.id}
              canEdit={canEdit}
              addItem={addItem}
              setCell={setCell}
              dependentsByItem={dependentsByItem}
            />
          ))}
        </div>
      </DndContext>
    </div>
  );
}

function KanbanColumnView({
  column,
  foldWhenEmpty,
  cellMap,
  cardColumns,
  members,
  firstGroupId,
  groupColumnId,
  canEdit,
  addItem,
  setCell,
  dependentsByItem,
}: {
  column: KanbanColumn;
  /** Fold to a strip while this lane has no cards. */
  foldWhenEmpty: boolean;
  /** False for view-only access: cards do not drag and there is no quick-add. */
  canEdit: boolean;
  cellMap: Map<string, CacheCellValue["value"]>;
  cardColumns: CardColumns;
  members: EditorMember[];
  firstGroupId: string | undefined;
  groupColumnId: string;
  /** Priority pills only: item id → direct-dependent count. */
  dependentsByItem: Map<string, number>;
  addItem: (
    vars: {
      groupId: string;
      name: string;
      /** Written optimistically onto the new row (Kanban: this column's status). */
      cell?: { columnId: string; value: unknown };
    },
    callbacks?: {
      onSuccess?: (item: CacheItem) => void;
      onError?: (err: Error) => void;
    },
  ) => void;
  setCell: SetCell;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  // Virtualize the card list so large columns don't render every card to the DOM.
  const scrollRef = useRef<HTMLDivElement>(null);
  // React Compiler safely skips memoizing this component because useVirtualizer
  // returns non-memoizable functions; that fallback is correct here.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: column.cards.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => CARD_HEIGHT,
    overscan: 8,
    // Cards are variable height; measure each so absolutely-positioned slots
    // don't overlap. getBoundingClientRect().height is 0 in jsdom — fall back
    // to the estimate so tests don't collapse every card to 0px.
    measureElement: (el) => el.getBoundingClientRect().height || CARD_HEIGHT,
  });

  // Opened by hand, for this visit: it is an arrangement, not a board setting.
  const [opened, setOpened] = useState(false);
  if (foldWhenEmpty && !opened && column.cards.length === 0) {
    return (
      <section
        // Still the drop target, so a card can be dragged into an empty status.
        ref={setNodeRef}
        aria-label={column.label}
        className={cn(
          "bg-surface-sunken hover:border-border-hover flex w-11 shrink-0 rounded-lg border transition-colors pointer-coarse:box-content",
          isOver && "ring-ring ring-2",
        )}
      >
        <button
          type="button"
          aria-label={`Open ${column.label}, empty`}
          onClick={() => setOpened(true)}
          className="focus-visible:ring-ring flex w-full flex-col items-center gap-3 rounded-lg py-3 focus-visible:ring-2 focus-visible:outline-none"
        >
          <span
            aria-hidden
            className="bg-muted-foreground/60 size-2 shrink-0 rounded-full"
            style={column.color ? { backgroundColor: column.color } : undefined}
          />
          <span className="text-muted-foreground max-h-64 truncate text-xs font-medium [writing-mode:vertical-rl]">
            {column.label}
          </span>
          <span className="text-muted-foreground text-xs tabular-nums">0</span>
        </button>
      </section>
    );
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={column.label}
      className={cn(
        // Lane is sunken so the raised cards lift off it (the previous
        // surface-muted lane sat lighter than the cards, making them recede).
        "bg-surface-sunken flex w-72 shrink-0 flex-col rounded-lg border",
        isOver && "ring-ring ring-2",
      )}
    >
      {/* Column header — outside the scroll container */}
      <header className="flex items-center gap-2 px-3 py-2.5">
        {column.color ? (
          <ColorChip color={column.color}>{column.label}</ColorChip>
        ) : (
          <span className="flex items-center gap-2">
            <span
              className="bg-muted-foreground/60 size-2 shrink-0 rounded-full"
              aria-hidden
            />
            <Kicker>{column.label}</Kicker>
          </span>
        )}
        <span className="bg-accent text-muted-foreground ml-auto rounded-sm px-2 py-0.5 text-xs font-medium tabular-nums">
          {column.cards.length}
        </span>
      </header>

      {/* Virtualized card scroll area */}
      <div
        data-scroll-container
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-2"
      >
        {/* Sizer div — sets the total scrollable height for the virtualizer */}
        <div
          className="relative"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map((vc) => {
            const card = column.cards[vc.index];
            return (
              <div
                key={card.id}
                data-index={vc.index}
                ref={virtualizer.measureElement}
                className="absolute top-0 left-0 w-full pb-2"
                style={{ transform: `translateY(${vc.start}px)` }}
              >
                <KanbanCard
                  item={card}
                  fromColId={column.id}
                  cellMap={cellMap}
                  cardColumns={cardColumns}
                  members={members}
                  dependents={dependentsByItem.get(card.id) ?? 0}
                  canEdit={canEdit}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick-add control — outside the scroll container. Editors only. */}
      {canEdit && (
        <AddCardInput
          groupId={firstGroupId}
          columnLabel={column.label}
          optionId={column.optionId}
          groupColumnId={groupColumnId}
          addItem={addItem}
          setCell={setCell}
          autoFocus={opened && column.cards.length === 0}
        />
      )}
    </section>
  );
}

const KanbanCard = memo(function KanbanCard({
  item,
  fromColId,
  cellMap,
  cardColumns,
  members,
  dependents = 0,
  canEdit,
}: {
  item: CacheItem;
  /** False for view-only access: the card is not a draggable at all. */
  canEdit: boolean;
  fromColId: string;
  cellMap: Map<string, CacheCellValue["value"]>;
  cardColumns: CardColumns;
  members: EditorMember[];
  /** Priority pills only: direct dependents of this card's item. */
  dependents?: number;
}) {
  const dragData: CardDragData = { itemId: item.id, fromColId };
  // Temp-row rule — a not-yet-persisted card can't be moved between columns
  // (`onCardDropped` refuses it too; this stops the drag from starting at all).
  const pending = isOptimisticId(item.id);
  const intelMatch = useIntelMatch(item.id);
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: item.id,
      disabled: pending || !canEdit,
      data: dragData,
    });

  // The in-view presence signal for a Kanban card is "someone is dragging it":
  // two people grabbing the same card is a real collision. Broadcast focus
  // while this card is being dragged; the ring surfaces other users' drags.
  const target = presenceTarget.card(item.id);
  usePresenceFocus({ viewKind: "kanban", targetId: target }, isDragging);

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  // Only fields with a value reach the card — a present cell, never a lonely
  // icon or empty pill reserving space.
  const cellOf = (col: CacheColumn) =>
    (cellMap.get(cellKey(item.id, col.id)) ?? null) as Json;
  const pills = cardColumns.pills.filter(
    (c) => !isCardCellEmpty(c.kind, cellOf(c), dependents),
  );
  const meta = cardColumns.meta.filter(
    (c) => !isCardCellEmpty(c.kind, cellOf(c)),
  );

  return (
    <article
      ref={setNodeRef}
      style={style}
      // View only: no listeners and no draggable attributes, so no mouse,
      // touch (long-press) or keyboard sensor can start a drag.
      {...(canEdit ? listeners : undefined)}
      {...(canEdit ? attributes : undefined)}
      className={cn(
        "bg-surface focus-visible:ring-ring shadow-card card-lift border-border hover:border-border-hover relative rounded-lg border p-3 text-left focus-visible:ring-2 focus-visible:outline-none",
        canEdit && "cursor-grab",
        isDragging && "opacity-50",
        intelRowClasses(intelMatch),
      )}
    >
      <PresenceRing target={target} />
      <div className="flex items-start">
        <p className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-medium">
          {item.name}
        </p>
        {!pending && <UpdateIndicator itemId={item.id} name={item.name} />}
      </div>

      {pills.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {pills.map((col) => (
            <CellRenderer
              key={col.id}
              kind={col.kind}
              value={cellOf(col)}
              settings={(col.settings ?? {}) as Settings}
              members={members}
              dependents={col.kind === "priority" ? dependents : undefined}
            />
          ))}
        </div>
      )}

      {meta.length > 0 && (
        <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {meta.map((col) => (
            <span
              key={col.id}
              className={cn(
                "inline-flex min-w-0 items-center gap-1.5 text-xs",
                col.kind === "percent" && "min-w-[9rem] flex-1",
              )}
            >
              {/* Faces speak for themselves; a date or a number needs to say
                  which one it is. */}
              {col.kind === "people" ? null : (
                <span className="max-w-24 shrink-0 truncate" title={col.name}>
                  {col.name}
                </span>
              )}
              <span
                className={cn(
                  "text-foreground flex min-w-0 items-center",
                  col.kind === "percent" && "flex-1",
                )}
              >
                <CellRenderer
                  kind={col.kind}
                  value={cellOf(col)}
                  settings={(col.settings ?? {}) as Settings}
                  members={members}
                />
              </span>
            </span>
          ))}
        </div>
      )}
    </article>
  );
});

function AddCardInput({
  groupId,
  columnLabel,
  optionId,
  groupColumnId,
  addItem,
  setCell,
  autoFocus = false,
}: {
  /** The lane was just opened from its folded strip: focus moves here. */
  autoFocus?: boolean;
  groupId: string | undefined;
  columnLabel: string;
  /** The status option this column represents; null for the No-status column. */
  optionId: string | null;
  groupColumnId: string;
  addItem: (
    vars: {
      groupId: string;
      name: string;
      /** Written optimistically onto the new row (Kanban: this column's status). */
      cell?: { columnId: string; value: unknown };
    },
    callbacks?: {
      onSuccess?: (item: CacheItem) => void;
      onError?: (err: Error) => void;
    },
  ) => void;
  setCell: SetCell;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const status = useFieldStatus(error);

  /**
   * The add is optimistic (see `addItemMutation`), so this input has nothing to
   * wait for: it clears at once and never disables, which is also what keeps
   * focus in it mid-burst (it used to disable itself, dropping focus to
   * <body>, and needed `useRestoreFocusAfterPending` to claw it back).
   *
   * Quick-add creates the item in the first group and — for an option column —
   * sets its status to that column's option so the card lands where the user
   * added it. That status is passed as the add's `cell` so the TEMP card is
   * already in this column (no "No status" flash, no jump when the real write
   * lands); `setCell` on success is what actually persists it. The No-status
   * column (optionId === null) leaves the status unset.
   */
  function commit() {
    const trimmed = name.trim();
    if (!trimmed || !groupId) return;
    setError(null);
    setName("");
    addItem(
      {
        groupId,
        name: trimmed,
        cell:
          optionId !== null
            ? { columnId: groupColumnId, value: { optionId } }
            : undefined,
      },
      {
        onSuccess: (item) => {
          if (optionId !== null) {
            setCell({
              itemId: item.id,
              columnId: groupColumnId,
              value: { optionId },
            });
          }
        },
        onError: (err) => {
          // Name the row that failed: by now the user may already be typing the
          // next one, in which case their draft wins and the failed text is
          // only recoverable from this message.
          setError(`Couldn't add "${trimmed}" — ${err.message}`);
          setName((current) => (current === "" ? trimmed : current));
        },
      },
    );
  }

  return (
    <div className="px-2 pb-2">
      <div className="flex items-center gap-2 px-1">
        <QuickAddButton
          label={`Create item in ${columnLabel}`}
          disabled={!groupId || !name.trim()}
          onAdd={commit}
        />
        <input
          autoFocus={autoFocus}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              commit();
            }
          }}
          disabled={!groupId}
          enterKeyHint="done"
          placeholder="Add item"
          aria-label={`Add item to ${columnLabel}`}
          className="text-foreground placeholder:text-muted-foreground focus-visible:ring-ring min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:rounded-sm focus-visible:ring-2 disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:text-base"
          {...status.controlProps}
        />
      </div>
      <FieldStatus field={status} className="px-1" />
    </div>
  );
}

// Re-exported for downstream consumers that want the unset-column sentinel.
export { NO_STATUS_ID };
