"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { BoardCache, CacheColumn } from "@/lib/boards/cache";
import {
  buildCalendarMonth,
  layOutWeek,
  type PlacedInterval,
} from "@/lib/boards/calendar";
import { itemDateRange } from "@/lib/boards/dates";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Kicker } from "@/components/ui/kicker";
import { EventBar } from "./EventBar";

const MONTH_LANE_CAP = 3;
/** One lane: a 20px entry and a 2px gap. */
const MONTH_LANE_PX = 22;

type CellMap = Map<string, BoardCache["cellValues"][number]["value"]>;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarMonth({
  monthISO,
  today,
  items,
  cellValues,
  dateColumnId,
  statusColumn,
  cellMap,
  onDayClick,
  onItemTap,
}: {
  monthISO: string;
  today: string;
  items: { id: string; name: string }[];
  cellValues: BoardCache["cellValues"];
  dateColumnId: string;
  statusColumn: CacheColumn | undefined;
  cellMap: CellMap;
  /** Click/Enter on a day adds an item there. Absent for view-only access:
   * the day is then a plain cell and the event chips are not draggable. */
  onDayClick?: (dayISO: string) => void;
  /** Tap on a chip/overflow row — carries the tapped element's rect so the
   * board can anchor the quick-edit peek. */
  onItemTap?: (itemId: string, anchorRect: DOMRect) => void;
}) {
  const month = useMemo(
    () => buildCalendarMonth(monthISO, items, cellValues, dateColumnId),
    [monthISO, items, cellValues, dateColumnId],
  );

  return (
    <div
      data-scroll-container
      className="flex min-h-0 flex-1 flex-col overflow-auto px-4 py-3"
    >
      <div className="mb-1 grid grid-cols-7 gap-px">
        {WEEKDAYS.map((d) => (
          <Kicker key={d} className="block px-1">
            {d}
          </Kicker>
        ))}
      </div>

      <div className="bg-border flex flex-1 flex-col gap-px rounded-md border">
        {month.weeks.map((week) => {
          const weekStartISO = week[0].dateISO;
          const placed = layOutWeek(
            weekStartISO,
            items,
            cellValues,
            dateColumnId,
          );
          const visible = placed.filter((p) => p.lane < MONTH_LANE_CAP);
          // Hidden interval count per column (1..7).
          const overflow = Array.from({ length: 7 }, (_, c) =>
            placed.filter(
              (p) =>
                p.lane >= MONTH_LANE_CAP &&
                p.startCol <= c + 1 &&
                p.endCol >= c + 1,
            ),
          );
          return (
            <div
              key={weekStartISO}
              className="relative grid min-h-0 flex-1 grid-cols-7 gap-px"
            >
              {/* Day cells */}
              {week.map((day, dayIdx) => {
                const isWeekend = dayIdx === 0 || dayIdx === 6;
                return (
                  <div
                    key={day.dateISO}
                    {...(onDayClick
                      ? {
                          role: "button",
                          tabIndex: 0,
                          "aria-label": `Add item on ${day.dateISO}`,
                          onClick: () => onDayClick(day.dateISO),
                          onKeyDown: (e: React.KeyboardEvent) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onDayClick(day.dateISO);
                            }
                          },
                        }
                      : null)}
                    className={cn(
                      "bg-surface flex min-h-[6.5rem] flex-col p-1.5",
                      onDayClick && "hover:bg-surface-muted cursor-pointer",
                      !day.inMonth && "bg-surface-muted opacity-50",
                      day.inMonth && isWeekend && "bg-surface-muted/40",
                      day.dateISO === today &&
                        "ring-primary/50 ring-1 ring-inset",
                    )}
                  >
                    <div className="flex items-center justify-end">
                      <span
                        className={cn(
                          "text-2xs tabular-nums",
                          day.dateISO === today
                            ? "text-primary font-bold"
                            : "text-muted-foreground",
                        )}
                      >
                        {Number(day.dateISO.split("-")[2])}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Lane overlay: bars positioned by grid column/row. It spans the
                  full week so its columns are the day columns; the breathing
                  room sits on each bar instead. */}
              <div
                className="pointer-events-none absolute inset-x-0 top-7 grid grid-cols-7 gap-px"
                style={{ gridAutoRows: `${MONTH_LANE_PX}px` }}
              >
                {visible.map((iv) => (
                  <div
                    key={`${iv.itemId}-${weekStartISO}`}
                    className={cn(
                      "pointer-events-auto min-w-0",
                      !iv.continuesLeft && "pl-1.5",
                      !iv.continuesRight && "pr-1.5",
                    )}
                    style={{
                      gridColumn: `${iv.startCol} / ${iv.endCol + 1}`,
                      gridRow: iv.lane + 1,
                    }}
                  >
                    <BarForDay
                      interval={iv}
                      weekStartISO={weekStartISO}
                      cellValues={cellValues}
                      dateColumnId={dateColumnId}
                      statusColumn={statusColumn}
                      cellMap={cellMap}
                      onItemTap={onItemTap}
                      draggable={!!onDayClick}
                    />
                  </div>
                ))}
              </div>

              {/* "+N more" row beneath the cap. */}
              <div
                className="pointer-events-none absolute inset-x-0 grid grid-cols-7 gap-px"
                style={{
                  top: `calc(1.75rem + ${MONTH_LANE_CAP * MONTH_LANE_PX}px)`,
                }}
              >
                {overflow.map((hidden, c) =>
                  hidden.length > 0 ? (
                    <DayMorePopover
                      key={c}
                      colIndex={c}
                      hidden={hidden}
                      onItemTap={onItemTap}
                    />
                  ) : (
                    <span key={c} />
                  ),
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Resolve the drop-anchor day for a bar (its real start day — needed for the
 * drag delta math in `onEventDropped`) and render it. `itemDateRange` needs the
 * raw `CacheCellValue[]`, so `cellValues` is threaded in alongside the value map.
 */
function BarForDay({
  interval,
  weekStartISO,
  cellValues,
  dateColumnId,
  statusColumn,
  cellMap,
  onItemTap,
  draggable,
}: {
  interval: PlacedInterval;
  weekStartISO: string;
  cellValues: BoardCache["cellValues"];
  dateColumnId: string;
  statusColumn: CacheColumn | undefined;
  cellMap: CellMap;
  onItemTap?: (itemId: string, anchorRect: DOMRect) => void;
  draggable: boolean;
}) {
  const range = itemDateRange(interval.itemId, cellValues, dateColumnId);
  const fromDayISO = range?.start ?? weekStartISO;
  return (
    <EventBar
      interval={interval}
      fromDayISO={fromDayISO}
      weekStartISO={weekStartISO}
      dateColumnId={dateColumnId}
      statusColumn={statusColumn}
      cellMap={cellMap}
      onOpen={onItemTap}
      draggable={draggable}
    />
  );
}

function DayMorePopover({
  colIndex,
  hidden,
  onItemTap,
}: {
  colIndex: number;
  hidden: PlacedInterval[];
  onItemTap?: (itemId: string, anchorRect: DOMRect) => void;
}) {
  return (
    <div
      style={{ gridColumn: `${colIndex + 1} / ${colIndex + 2}` }}
      className="pointer-events-auto min-w-0 px-1.5"
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            className="text-muted-foreground hover:bg-state-hover text-3xs w-full rounded px-1 text-left"
          >
            +{hidden.length} more
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-1">
          <ul className="flex flex-col">
            {hidden.map((iv) => (
              <li key={iv.itemId}>
                <button
                  type="button"
                  onClick={(e) =>
                    onItemTap?.(
                      iv.itemId,
                      e.currentTarget.getBoundingClientRect(),
                    )
                  }
                  className="hover:bg-state-hover w-full truncate rounded px-2 py-1 text-left text-sm pointer-coarse:min-h-11"
                >
                  {iv.name}
                </button>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
