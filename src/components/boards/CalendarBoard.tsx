"use client";

import { openItemUpdates as openItemPanel } from "@/components/boards/UpdateIndicator";
import { memo, useState, useTransition, useMemo } from "react";
import { toast } from "sonner";
import { DndContext, pointerWithin, type DragEndEvent } from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LazyCalendar, preloadCalendar } from "@/components/ui/lazy-calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { isoToLocalDate, localDateToISO } from "@/lib/boards/iso-date";
import { useCoarsePointer } from "@/lib/hooks/use-coarse-pointer";

import type { BoardPayload } from "@/lib/boards/queries";
import { buildCellMap, cellKey } from "@/lib/boards/cache";
import { useBoardCache } from "@/lib/boards/use-board-cache";
import { useBoardMutations } from "@/lib/boards/use-board-mutations";
import { useIntelItemIds } from "@/lib/boards/intelligence/context";
import { narrowItemsToSignal } from "@/lib/boards/intelligence/signals";
import {
  onEventDropped,
  weekStartOnOrBefore,
  addDaysISO,
} from "@/lib/boards/calendar";
import { resolveDateColumn, itemDateRange } from "@/lib/boards/dates";
import { useTouchAwareSensors } from "@/lib/dnd/sensors";
import { updateBoardView } from "@/lib/boards/view-actions";
import { BoardHeader } from "@/components/boards/BoardHeader";
import type { BoardAccess, HeaderGrant } from "@/components/boards/BoardHeader";
import type { EditorMember } from "@/components/boards/cells/editors";
import { NO_GRANTS, NO_MEMBERS } from "@/components/boards/empty-props";
import {
  CalendarControls,
  type CalendarMode,
} from "@/components/boards/calendar/CalendarControls";
import { CalendarMonth } from "@/components/boards/calendar/CalendarMonth";
import { CalendarWeek } from "@/components/boards/calendar/CalendarWeek";
import { CalendarAgenda } from "@/components/boards/calendar/CalendarAgenda";
import type { ChipDragData } from "@/components/boards/calendar/EventBar";
import {
  ItemQuickEdit,
  type QuickEditTarget,
} from "@/components/boards/quick-edit/ItemQuickEdit";

function firstOfMonth(dateISO: string): string {
  const [y, m] = dateISO.split("-");
  return `${y}-${m}-01`;
}
function shiftMonth(monthISO: string, delta: number): string {
  const [y, m] = monthISO.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function monthLabel(monthISO: string): string {
  const [y, m] = monthISO.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
function weekLabel(weekStartISO: string): string {
  const end = addDaysISO(weekStartISO, 6);
  const f = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return `${f(weekStartISO)} – ${f(end)}`;
}
function lastOfMonthISO(monthISO: string): string {
  const [y, m] = monthISO.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)); // day 0 of next month = last day
  return `${y}-${String(m).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// Memoized for the same reason as BoardTable / KanbanBoard: it re-renders on
// real cache changes via its own useBoardCache subscription, and every prop
// BoardViews passes is referentially stable, so it can skip the parent
// re-renders driven by presence heartbeats.
export const CalendarBoard = memo(CalendarBoardInner);

function CalendarBoardInner({
  payload,
  selectedViewId,
  members = NO_MEMBERS,
  access = "owner",
  grants = NO_GRANTS,
  currentUserId = "",
}: {
  payload: BoardPayload;
  members?: EditorMember[];
  selectedViewId: string;
  access?: BoardAccess;
  grants?: HeaderGrant[];
  /** Authors optimistic temp rows (see `useBoardMutations`). */
  currentUserId?: string;
}) {
  const { data: cache } = useBoardCache(payload.board.id, payload);
  const { setCell, clearCellValue, addItem } = useBoardMutations(
    payload.board.id,
    currentUserId,
  );
  const [, startTransition] = useTransition();
  // The board's one edit bit (direct board grant or folder grant). View only:
  // chips do not drag, a day is not an add target, a tap opens the item
  // panel (never the quick-edit peek), and the date-column pick is local.
  const canEdit = access !== "viewer";

  // The view config carries the persisted date column. Hold a local override so
  // switching the date column re-lays the calendar instantly (memoized over the
  // in-memory cache) with no `router.refresh()` refetch; persist in background.
  const selectedView = payload.views.find((v) => v.id === selectedViewId);
  const serverConfig = (selectedView?.config ?? null) as {
    date_column_id?: string | null;
  } | null;
  const serverDateColumnId = serverConfig?.date_column_id ?? null;

  const [dateColumnOverride, setDateColumnOverride] = useState<string | null>(
    serverDateColumnId,
  );
  // Reconcile if the server prop changes under us (adjust-state-during-render).
  const [syncedServerDateId, setSyncedServerDateId] =
    useState(serverDateColumnId);
  if (serverDateColumnId !== syncedServerDateId) {
    setSyncedServerDateId(serverDateColumnId);
    setDateColumnOverride(serverDateColumnId);
  }

  const dateColumn = resolveDateColumn(cache.columns, {
    date_column_id: dateColumnOverride,
  });
  const dateColumns = cache.columns.filter((c) => c.kind === "date");
  const statusColumn = useMemo(
    () => cache.columns.find((c) => c.kind === "status"),
    [cache.columns],
  );
  const percentColumn = useMemo(
    () => cache.columns.find((c) => c.kind === "percent"),
    [cache.columns],
  );

  const [mode, setMode] = useState<CalendarMode>("month");
  // The tapped chip/row the quick-edit peek is anchored to (null = closed).
  const [quickEdit, setQuickEdit] = useState<QuickEditTarget | null>(null);
  const [cursorISO, setCursorISO] = useState<string>(() => {
    if (dateColumn) {
      const first = cache.cellValues.find(
        (cv) =>
          cv.column_id === dateColumn.id &&
          typeof (cv.value as Record<string, unknown>)?.date === "string",
      );
      const date = first ? (first.value as { date: string }).date : null;
      if (date) return date;
    }
    return todayISO();
  });

  const cellMap = useMemo(
    () => buildCellMap(cache.cellValues),
    [cache.cellValues],
  );

  // Active Intelligence chip → narrow the items the month/week/agenda lay out.
  const intelItemIds = useIntelItemIds();
  const intelItems = useMemo(
    () => narrowItemsToSignal(cache.items, intelItemIds),
    [cache.items, intelItemIds],
  );

  const sensors = useTouchAwareSensors();
  const touch = useCoarsePointer();

  if (!dateColumn) {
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
        />
        <div className="flex flex-1 items-center justify-center p-8">
          <p className="text-muted-foreground text-sm">
            Add a Date column to use the Calendar view.
          </p>
        </div>
      </div>
    );
  }

  const resolvedDateColumn = dateColumn;
  const tappedRange =
    quickEdit &&
    itemDateRange(quickEdit.itemId, cache.cellValues, resolvedDateColumn.id);
  const today = todayISO();
  const firstGroupId = cache.groups[0]?.id;

  const monthISO = firstOfMonth(cursorISO);
  const weekStartISO = weekStartOnOrBefore(cursorISO);
  const label =
    mode === "week" ? weekLabel(weekStartISO) : monthLabel(monthISO);

  function nav(delta: number) {
    setCursorISO((c) =>
      mode === "week"
        ? addDaysISO(c, delta * 7)
        : shiftMonth(firstOfMonth(c), delta),
    );
  }

  function handleDateColumnChange(columnId: string) {
    setQuickEdit(null);
    const previous = dateColumnOverride;
    // Apply immediately so the memoized re-layout happens this render — no refetch.
    setDateColumnOverride(columnId);
    // View only: the re-layout is local. The view config is a board write.
    if (!canEdit) return;
    // Persist in the background; on failure revert the override + surface it.
    startTransition(async () => {
      const res = await updateBoardView({
        viewId: selectedViewId,
        config: { date_column_id: columnId },
      });
      if (!res.ok) {
        setDateColumnOverride(previous);
        toast.error(
          "Couldn't change the date column — your change was undone.",
          {
            description: res.error,
          },
        );
      }
    });
  }

  function reschedule(itemId: string, fromDayISO: string, toDayISO: string) {
    if (!canEdit || fromDayISO === toDayISO) return;
    const range = itemDateRange(
      itemId,
      cache.cellValues,
      resolvedDateColumn.id,
    );
    if (!range) return;
    onEventDropped(
      itemId,
      fromDayISO,
      toDayISO,
      range,
      resolvedDateColumn.id,
      setCell,
    );
  }

  function handleDragEnd({ active, over, activatorEvent }: DragEndEvent) {
    const data = active.data.current as ChipDragData | undefined;
    if (
      !canEdit ||
      !over ||
      !data ||
      data.dateColumnId !== resolvedDateColumn.id
    )
      return;
    // The pointer may be anywhere on a multi-day segment. Keep the day
    // under the finger anchored, including segments continued from last week.
    const rect = active.rect.current.initial;
    const point = getEventCoordinates(activatorEvent);
    const offset =
      point && rect && rect.width > 0
        ? Math.floor(((point.x - rect.left) / rect.width) * data.visibleDays)
        : 0;
    const grabbedDay = addDaysISO(
      data.fromDayISO,
      Math.max(0, Math.min(data.visibleDays - 1, offset)),
    );
    reschedule(data.itemId, grabbedDay, String(over.id));
  }

  function handleDayClick(dayISO: string) {
    if (!canEdit || !firstGroupId) return;
    addItem(
      { groupId: firstGroupId, name: "New item" },
      {
        onSuccess: (item) => {
          setCell({
            itemId: item.id,
            columnId: resolvedDateColumn.id,
            value: { date: dayISO },
          });
        },
      },
    );
  }

  // Touch always offers rescheduling. Preserve the direct desktop shortcut
  // to the item panel for date-only boards, and for viewers on every device.
  function handleItemTap(itemId: string, anchorRect: DOMRect) {
    if (canEdit && (touch || statusColumn || percentColumn))
      setQuickEdit({ itemId, anchorRect });
    else openItemPanel(itemId);
  }

  const shared = {
    today,
    items: intelItems,
    cellValues: cache.cellValues,
    dateColumnId: resolvedDateColumn.id,
    statusColumn,
    cellMap,
    onItemTap: handleItemTap,
  };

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
      />

      <CalendarControls
        mode={mode}
        onModeChange={setMode}
        label={label}
        onPrev={() => nav(-1)}
        onNext={() => nav(1)}
        onToday={() => setCursorISO(todayISO())}
        dateColumns={dateColumns}
        activeDateColumnId={resolvedDateColumn.id}
        onDateColumnChange={handleDateColumnChange}
      />

      {mode === "agenda" ? (
        <CalendarAgenda
          {...shared}
          fromISO={monthISO}
          toISO={lastOfMonthISO(monthISO)}
        />
      ) : (
        <DndContext
          id={`calendar-${selectedViewId}`}
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragEnd={handleDragEnd}
        >
          {mode === "week" ? (
            <CalendarWeek
              {...shared}
              weekStartISO={weekStartISO}
              onDayClick={canEdit ? handleDayClick : undefined}
            />
          ) : (
            <CalendarMonth
              {...shared}
              monthISO={monthISO}
              onDayClick={canEdit ? handleDayClick : undefined}
            />
          )}
        </DndContext>
      )}

      {canEdit && quickEdit && (
        <ItemQuickEdit
          target={quickEdit}
          itemName={
            cache.items.find((i) => i.id === quickEdit.itemId)?.name ?? ""
          }
          statusColumn={statusColumn ?? null}
          percentColumn={percentColumn ?? null}
          statusValue={
            statusColumn
              ? ((cellMap.get(cellKey(quickEdit.itemId, statusColumn.id)) ??
                  null) as { optionId: string | null } | null)
              : null
          }
          percentValue={
            percentColumn
              ? ((cellMap.get(cellKey(quickEdit.itemId, percentColumn.id)) ??
                  null) as { percent: number } | null)
              : null
          }
          setCell={setCell}
          clearCellValue={clearCellValue}
          onOpenItem={openItemPanel}
          onClose={() => setQuickEdit(null)}
        >
          {tappedRange && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onPointerEnter={preloadCalendar}
                  onFocus={preloadCalendar}
                >
                  <CalendarDays aria-hidden /> Reschedule
                </Button>
              </PopoverTrigger>
              <PopoverContent
                aria-label="Choose a new start date"
                className="max-h-[var(--radix-popover-content-available-height)] w-auto max-w-[calc(100vw-1rem)] overflow-auto p-2"
              >
                <LazyCalendar
                  mode="single"
                  required
                  autoFocus
                  defaultMonth={isoToLocalDate(tappedRange.start)}
                  selected={isoToLocalDate(tappedRange.start)}
                  onSelect={(date) => {
                    reschedule(
                      quickEdit.itemId,
                      tappedRange.start,
                      localDateToISO(date),
                    );
                    setQuickEdit(null);
                  }}
                />
              </PopoverContent>
            </Popover>
          )}
        </ItemQuickEdit>
      )}
    </div>
  );
}
