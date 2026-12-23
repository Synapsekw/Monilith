"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { BoardCache, CacheColumn } from "@/lib/boards/cache";
import {
  addDaysISO,
  buildCalendarMonth,
  layOutWeek,
  type PlacedInterval,
} from "@/lib/boards/calendar";
import { useCoarsePointer } from "@/lib/hooks/use-coarse-pointer";
import { CalendarDayCell } from "./CalendarDayCell";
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
  const touch = useCoarsePointer();
  const laneHeight = touch ? 46 : MONTH_LANE_PX;
  const dayHeader = touch ? 44 : 28;
  const month = useMemo(
    () => buildCalendarMonth(monthISO, items, cellValues, dateColumnId),
    [monthISO, items, cellValues, dateColumnId],
  );

  return (
    <div
      data-scroll-container
      className="flex min-h-0 flex-1 flex-col overflow-auto px-4 py-3"
    >
      <div className="mb-1 grid grid-cols-7 gap-px pointer-coarse:min-w-[330px]">
        {WEEKDAYS.map((d) => (
          <Kicker key={d} className="block px-1">
            {d}
          </Kicker>
        ))}
      </div>

      <div className="bg-border flex flex-1 flex-col gap-px rounded-md border pointer-coarse:min-w-[330px]">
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
          const lanes = visible.reduce(
            (count, iv) => Math.max(count, iv.lane + 1),
            0,
          );
          const overflowHeight = overflow.some((hidden) => hidden.length)
            ? laneHeight
            : 0;
          return (
            <div
              key={weekStartISO}
              style={{
                minHeight: Math.max(
                  104,
                  dayHeader + lanes * laneHeight + overflowHeight,
                ),
              }}
              className="relative grid min-h-0 flex-1 grid-cols-7 gap-px"
            >
              {/* Day cells */}
              {week.map((day, dayIdx) => {
                const isWeekend = dayIdx === 0 || dayIdx === 6;
                return (
                  <CalendarDayCell
                    key={day.dateISO}
                    iso={day.dateISO}
                    onDayClick={onDayClick}
                    className={cn(
                      "bg-surface flex min-h-[6.5rem] flex-col p-1.5",
                      !day.inMonth && "bg-surface-muted opacity-50",
                      day.inMonth && isWeekend && "bg-surface-muted/40",
                      day.dateISO === today &&
                        "ring-primary/50 ring-1 ring-inset",
                    )}
                  >
                    <span className="flex items-center justify-end">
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
                    </span>
                  </CalendarDayCell>
                );
              })}

              {/* Lane overlay: bars positioned by grid column/row. It spans the
                  full week so its columns are the day columns; the breathing
                  room sits on each bar instead. */}
              <div
                className="pointer-events-none absolute inset-x-0 grid grid-cols-7 gap-px"
                style={{ top: dayHeader, gridAutoRows: `${laneHeight}px` }}
              >
                {visible.map((iv) => (
                  <div
                    key={`${iv.itemId}-${weekStartISO}`}
                    className={cn(
                      "pointer-events-auto min-w-0",
                      !iv.continuesLeft && "pl-1.5 pointer-coarse:pl-px",
                      !iv.continuesRight && "pr-1.5 pointer-coarse:pr-px",
                    )}
                    style={{
                      gridColumn: `${iv.startCol} / ${iv.endCol + 1}`,
                      gridRow: iv.lane + 1,
                    }}
                  >
                    <EventBar
                      interval={iv}
                      weekStartISO={weekStartISO}
                      fromDayISO={addDaysISO(weekStartISO, iv.startCol - 1)}
                      dateColumnId={dateColumnId}
                      statusColumn={statusColumn}
                      cellMap={cellMap}
                      onOpen={onItemTap}
                      draggable={!!onDayClick}
                    />
                  </div>
                ))}
              </div>

              {/* "+N more" row beneath the cap. */}
              <div
                className="pointer-events-none absolute inset-x-0 grid grid-cols-7 gap-px"
                style={{ top: dayHeader + MONTH_LANE_CAP * laneHeight }}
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
      className="pointer-events-auto min-w-0 px-1.5 pointer-coarse:px-px"
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            className="text-muted-foreground hover:bg-state-hover text-3xs w-full rounded px-1 text-left pointer-coarse:min-h-11"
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
