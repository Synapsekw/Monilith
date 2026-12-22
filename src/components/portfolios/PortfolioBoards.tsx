import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Eye, Pencil } from "lucide-react";
import { NativeSelect } from "@/components/planning/fields";
import { PaceBar } from "@/components/planning/PaceBar";
import { PersonAvatar } from "@/components/planning/PersonAvatar";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/planning/pace";
import {
  boardProgress,
  sortBoards,
  type BoardSort,
} from "@/lib/portfolios/view";
import type { PortfolioRow } from "@/lib/portfolios/types";
import { cn } from "@/lib/utils";
import { HealthPill } from "./HealthPill";
import { BoardFacts } from "./PortfolioOverview";
import { PriorityPill } from "./PriorityPill";
import { boardName, boardPace, money, percent } from "./words";

const SORTS: { id: BoardSort; label: string; up: boolean }[] = [
  { id: "health", label: "Worst first", up: true },
  { id: "name", label: "Name", up: true },
  { id: "progress", label: "Progress", up: false },
  { id: "end", label: "End date", up: true },
  { id: "overdue", label: "Overdue", up: false },
  { id: "priority", label: "Priority", up: false },
  { id: "budget", label: "Budget", up: false },
];

const None = () => <span className="text-muted-foreground text-xs">None</span>;

/** Every board with every fact: a table where it fits, cards where it does not. */
export function PortfolioBoards({
  rows,
  today,
  canEdit,
  sort,
  onSort,
  onOpen,
}: {
  rows: PortfolioRow[];
  today: string;
  canEdit: boolean;
  sort: BoardSort;
  onSort: (sort: BoardSort) => void;
  onOpen: (placementId: string) => void;
}) {
  const list = sortBoards(rows, sort);

  function head(id: BoardSort, label: string, className?: string) {
    const on = sort === id;
    const { up } = SORTS.find((s) => s.id === id)!;
    const Arrow = up ? ArrowUp : ArrowDown;
    return (
      <Th
        className={className}
        sort={on ? (up ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          onClick={() => onSort(id)}
          className={cn(
            "hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1 rounded-sm outline-none focus-visible:ring-2 pointer-coarse:min-h-11",
            on && "text-foreground",
          )}
        >
          {label}
          {on ? <Arrow className="size-3" aria-hidden /> : null}
        </button>
      </Th>
    );
  }

  return (
    <div className="@container">
      <div className="bg-surface overflow-x-auto rounded-lg border @max-4xl:hidden">
        <table className="w-full text-sm">
          <caption className="sr-only">Boards in this portfolio</caption>
          <thead className="text-muted-foreground bg-surface-sunken text-left text-xs">
            <tr className="border-b">
              {head("name", "Board", "pl-4")}
              {head("health", "Health")}
              {head("progress", "Progress and pace")}
              {head("end", "Dates")}
              {head("overdue", "Overdue")}
              {head("priority", "Priority")}
              {head("budget", "Budget")}
              <Th>Owner</Th>
              <Th>
                <span className="sr-only">Details</span>
              </Th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((r) => (
              <tr
                key={r.id}
                data-testid="board-row"
                className="hover:bg-state-hover transition-colors"
              >
                <td className="max-w-56 py-2.5 pr-3 pl-4 font-medium">
                  {r.readable ? (
                    <Link
                      href={`/boards/${r.boardId}`}
                      prefetch={false}
                      className="focus-visible:ring-ring block truncate rounded-sm outline-none hover:underline focus-visible:ring-2"
                    >
                      {r.name}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">
                      {boardName(r)}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <HealthPill row={r} explain />
                </td>
                <td className="px-3 py-2.5">
                  {r.readable ? (
                    <>
                      <div className="flex w-40 items-center gap-2.5">
                        <PaceBar
                          progress={boardProgress(r)}
                          start={r.timelineStart}
                          end={r.timelineEnd}
                          today={today}
                        />
                        <span className="w-9 shrink-0 text-right text-xs tabular-nums">
                          {percent(boardProgress(r))}
                        </span>
                      </div>
                      <p className="text-muted-foreground text-xs whitespace-nowrap">
                        {boardPace(r, today)}
                      </p>
                    </>
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      Hidden
                    </span>
                  )}
                </td>
                <td className="text-muted-foreground px-3 py-2.5 text-xs whitespace-nowrap tabular-nums">
                  {r.timelineStart ? (
                    <span className="block">
                      {formatDay(r.timelineStart, today)}
                    </span>
                  ) : null}
                  {r.timelineEnd
                    ? `to ${formatDay(r.timelineEnd, today)}`
                    : r.timelineStart
                      ? "no end date"
                      : "None"}
                </td>
                <td
                  className={cn(
                    "px-3 py-2.5 text-xs tabular-nums",
                    r.overdueItems > 0
                      ? "text-destructive font-medium"
                      : "text-muted-foreground",
                  )}
                >
                  {r.overdueItems || "None"}
                </td>
                <td className="px-3 py-2.5">
                  <PriorityPill priority={r.priority} />
                </td>
                <td className="px-3 py-2.5 text-xs tabular-nums">
                  {r.budget === null ? <None /> : money(r.budget)}
                </td>
                <td className="px-3 py-2.5">
                  {r.ownerUserId ? <PersonAvatar person={r.owner} /> : <None />}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="pointer-coarse:size-11"
                    aria-label={`${canEdit ? "Edit" : "View"} ${boardName(r)}`}
                    onClick={() => onOpen(r.id)}
                  >
                    {canEdit ? (
                      <Pencil className="size-3.5" aria-hidden />
                    ) : (
                      <Eye className="size-3.5" aria-hidden />
                    )}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-2.5 @4xl:hidden">
        <NativeSelect
          aria-label="Sort boards by"
          className="w-36 self-end"
          value={sort}
          onChange={(e) => onSort(e.target.value as BoardSort)}
        >
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </NativeSelect>
        <ul className="flex flex-col gap-2.5">
          {list.map((r) => (
            <li
              key={r.id}
              data-testid="board-card"
              className="bg-surface relative flex flex-col gap-2 rounded-lg border p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  className="focus-visible:ring-ring min-w-0 truncate rounded-sm text-left text-sm font-semibold outline-none after:absolute after:inset-0 focus-visible:ring-2"
                >
                  {boardName(r)}
                </button>
                <span className="shrink-0">
                  <HealthPill row={r} />
                </span>
              </div>
              {r.readable ? (
                <div className="flex items-center gap-2.5">
                  <PaceBar
                    progress={boardProgress(r)}
                    start={r.timelineStart}
                    end={r.timelineEnd}
                    today={today}
                  />
                  <span className="text-xs font-medium tabular-nums">
                    {percent(boardProgress(r))}
                  </span>
                </div>
              ) : null}
              <p className="text-muted-foreground text-xs">
                <BoardFacts row={r} today={today} />
              </p>
              {r.ownerUserId || r.priority || r.budget !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {r.ownerUserId ? (
                    <PersonAvatar person={r.owner} named />
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      No owner
                    </span>
                  )}
                  <span className="flex items-center gap-2">
                    {r.priority ? <PriorityPill priority={r.priority} /> : null}
                    {r.budget !== null ? (
                      <span className="text-xs tabular-nums">
                        {money(r.budget)}
                      </span>
                    ) : null}
                  </span>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Th({
  sort,
  className,
  children,
}: {
  sort?: "ascending" | "descending" | "none";
  className?: string;
  children: ReactNode;
}) {
  return (
    <th
      scope="col"
      aria-sort={sort}
      className={cn("px-3 py-2 font-medium whitespace-nowrap", className)}
    >
      {children}
    </th>
  );
}
