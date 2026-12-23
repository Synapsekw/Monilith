"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { BoardCache, CacheColumn } from "@/lib/boards/cache";
import { addDaysISO, layOutWeek } from "@/lib/boards/calendar";
import { useCoarsePointer } from "@/lib/hooks/use-coarse-pointer";
import { CalendarDayCell } from "./CalendarDayCell";
import { Kicker } from "@/components/ui/kicker";
import { EventBar } from "./EventBar";

type CellMap = Map<string, BoardCache["cellValues"][number]["value"]>;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarWeek({
  weekStartISO,
  today,
  items,
  cellValues,
  dateColumnId,
  statusColumn,
  cellMap,
  onDayClick,
  onItemTap,
}: {
  weekStartISO: string;
  today: string;
  items: { id: string; name: string }[];
  cellValues: BoardCache["cellValues"];
  dateColumnId: string;
  statusColumn: CacheColumn | undefined;
  cellMap: CellMap;
  /** Click/Enter on a day adds an item there. Absent for view-only access:
   * the day is then a plain cell and the event chips are not draggable. */
  onDayClick?: (dayISO: string) => void;
  /** Tap on a chip — carries the tapped element's rect so the board can
   * anchor the quick-edit peek. */
  onItemTap?: (itemId: string, anchorRect: DOMRect) => void;
}) {
  const touch = useCoarsePointer();
  const laneHeight = touch ? 46 : 24;
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysISO(weekStartISO, i)),
    [weekStartISO],
  );
  const placed = useMemo(
    () => layOutWeek(weekStartISO, items, cellValues, dateColumnId),
    [weekStartISO, items, cellValues, dateColumnId],
  );
  const laneCount = placed.reduce((m, p) => Math.max(m, p.lane + 1), 0);

  return (
    <div
      data-scroll-container
      className="flex min-h-0 flex-1 flex-col overflow-auto px-4 py-3"
    >
      <div className="grid shrink-0 grid-cols-7 gap-px overflow-hidden rounded-t-md border pointer-coarse:min-w-[330px]">
        {days.map((iso, i) => (
          <div
            key={iso}
            className={cn(
              "border-r p-2 last:border-r-0",
              iso === today && "bg-primary/8",
            )}
          >
            <Kicker className="block">{WEEKDAYS[i]}</Kicker>
            <div
              className={cn(
                "text-base font-semibold tabular-nums",
                iso === today && "text-primary",
              )}
            >
              {Number(iso.split("-")[2])}
            </div>
          </div>
        ))}
      </div>

      <div
        className="relative grid min-h-0 flex-1 grid-cols-7 rounded-b-md border border-t-0 pointer-coarse:min-w-[330px]"
        style={{
          minHeight: `${Math.max(laneCount, 4) * laneHeight + (touch ? 60 : 16)}px`,
        }}
      >
        {days.map((iso) => (
          <CalendarDayCell
            key={iso}
            iso={iso}
            onDayClick={onDayClick}
            className={cn(
              "border-border border-r last:border-r-0",
              iso === today && "bg-primary/8",
            )}
          />
        ))}
        <div
          className="pointer-events-none absolute inset-x-0 top-2 grid grid-cols-7"
          style={{ gridAutoRows: `${laneHeight}px` }}
        >
          {placed.map((iv) => {
            return (
              <div
                key={iv.itemId}
                className="pointer-events-auto mx-px min-w-0"
                style={{
                  gridColumn: `${iv.startCol} / ${iv.endCol + 1}`,
                  gridRow: iv.lane + 1,
                }}
              >
                <EventBar
                  interval={iv}
                  fromDayISO={addDaysISO(weekStartISO, iv.startCol - 1)}
                  weekStartISO={weekStartISO}
                  dateColumnId={dateColumnId}
                  statusColumn={statusColumn}
                  cellMap={cellMap}
                  onOpen={onItemTap}
                  draggable={!!onDayClick}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
