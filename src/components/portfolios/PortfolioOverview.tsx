import type { ReactNode } from "react";
import { PaceBar, PaceLegend } from "@/components/planning/PaceBar";
import { PLAN_HEALTH } from "@/components/planning/health";
import { percent } from "@/lib/planning/pace";
import { cn } from "@/lib/utils";
import {
  boardHealth,
  boardProgress,
  healthDiffers,
  sortBoards,
} from "@/lib/portfolios/view";
import type { PortfolioRow } from "@/lib/portfolios/types";
import { HealthPill } from "./HealthPill";
import { boardName, boardPace, endWords, money } from "./words";

function Panel({
  title,
  extra,
  children,
}: {
  title: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

/** Pace, overdue and end date of one board, as one line of quiet facts. */
export function BoardFacts({
  row,
  today,
}: {
  row: PortfolioRow;
  today: string;
}) {
  const end = endWords(row.timelineEnd, today);
  return (
    <>
      {boardPace(row, today)}
      {row.overdueItems > 0 ? (
        <>
          {" · "}
          <span className="text-destructive">{row.overdueItems} overdue</span>
        </>
      ) : null}
      {end ? ` · ${end}` : ""}
    </>
  );
}

/** Boards worst first, what people wrote about them, and where budget goes. */
export function PortfolioOverview({
  rows,
  today,
  canEdit,
  onOpen,
}: {
  rows: PortfolioRow[];
  today: string;
  canEdit: boolean;
  onOpen: (placementId: string) => void;
}) {
  const list = sortBoards(rows, "health");
  const notes = list.filter((r) => r.statusNote);
  const budgets = sortBoards(rows, "budget").filter((r) => r.budget !== null);
  const most = Math.max(1, ...budgets.map((r) => r.budget ?? 0));
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Panel title="Boards, worst first" extra={<PaceLegend />}>
        <ul className="-mx-4 -mb-4 divide-y border-t">
          {list.map((r) => (
            <li
              key={r.id}
              data-testid="overview-board"
              className="hover:bg-state-hover relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 transition-colors"
            >
              <button
                type="button"
                onClick={() => onOpen(r.id)}
                className="focus-visible:ring-ring truncate rounded-sm text-left text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:ring-2"
              >
                {boardName(r)}
              </button>
              <span>
                <HealthPill row={r} />
              </span>
              {r.readable ? (
                <div className="col-span-2 flex items-center gap-2.5">
                  <PaceBar
                    progress={boardProgress(r)}
                    start={r.timelineStart}
                    end={r.timelineEnd}
                    today={today}
                  />
                  <span className="w-9 shrink-0 text-right text-xs font-medium tabular-nums">
                    {percent(boardProgress(r))}
                  </span>
                </div>
              ) : null}
              <p className="text-muted-foreground col-span-2 text-xs">
                <BoardFacts row={r} today={today} />
                {healthDiffers(r) ? " · health set by hand" : ""}
              </p>
            </li>
          ))}
        </ul>
      </Panel>
      <div className="flex min-w-0 flex-col gap-3">
        <Panel title="Status notes">
          {notes.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {notes.map((r) => {
                const health = boardHealth(r);
                return (
                  <li key={r.id}>
                    <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <span
                        aria-hidden
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          health ? PLAN_HEALTH[health].bg : "bg-status-gray",
                        )}
                      />
                      <span className="truncate">{boardName(r)}</span>
                    </p>
                    <p className="text-sm break-words whitespace-pre-line">
                      {r.statusNote}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              No notes yet.{canEdit ? " Open a board to add one." : ""}
            </p>
          )}
        </Panel>
        <Panel title="Budget by board">
          {budgets.length > 0 ? (
            <ul className="flex flex-col gap-2.5">
              {budgets.map((r) => (
                <li key={r.id}>
                  <div className="mb-1 flex justify-between gap-3 text-xs">
                    <span className="truncate">{boardName(r)}</span>
                    <span className="font-medium tabular-nums">
                      {money(r.budget!)}
                    </span>
                  </div>
                  <div
                    aria-hidden
                    className="bg-surface-muted h-1.5 overflow-hidden rounded-sm"
                  >
                    <div
                      className="bg-chart-1 h-full rounded-sm"
                      style={{ width: `${(r.budget! / most) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">No budgets set.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
