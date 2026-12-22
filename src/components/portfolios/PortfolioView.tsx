"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  PlanningTabs,
  planningPanelProps,
} from "@/components/planning/PlanningTabs";
import { PlanningTimeline } from "@/components/planning/PlanningTimeline";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { setUrlParams } from "@/lib/planning/url-state";
import {
  BOARD_SORTS,
  boardHealth,
  boardProgress,
  summarize,
} from "@/lib/portfolios/view";
import { memberLabel, UNKNOWN_MEMBER } from "@/lib/ui/member-label";
import type { PortfolioRow, RowOwner } from "@/lib/portfolios/types";
import { AddBoardsDialog } from "./AddBoardsDialog";
import { BoardPanel } from "./BoardPanel";
import { PortfolioBoards } from "./PortfolioBoards";
import { PortfolioMenu } from "./PortfolioMenu";
import { PortfolioOverdue } from "./PortfolioOverdue";
import { PortfolioOverview } from "./PortfolioOverview";
import { PortfolioSummary } from "./PortfolioSummary";
import { boardName, endWords } from "./words";

const PANEL_ID = "portfolio-panel";
const OVERDUE_ID = "portfolio-overdue";
const NO_DATE = "9999-12-31";

/** One portfolio. Tab, sort, the overdue list and the open board live in the
 *  URL through the History API, so none of them costs a page request. */
export function PortfolioView({
  portfolio,
  rows,
  members,
  addableBoards,
  today,
  canEdit,
}: {
  portfolio: { id: string; name: string; description: string | null };
  rows: PortfolioRow[];
  members: RowOwner[];
  /** Boards of the same organization that are not in the portfolio yet. */
  addableBoards: { id: string; name: string }[];
  today: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get("view");
  const tab = view === "boards" || view === "timeline" ? view : "overview";
  const sort = BOARD_SORTS.find((s) => s === params.get("sort")) ?? "health";
  const overdueOpen = params.get("show") === "overdue";
  const open = rows.find((r) => r.id === params.get("board")) ?? null;
  const openBoard = (id: string) => setUrlParams({ board: id }, "push");
  const toggleOverdue = () =>
    setUrlParams({ show: overdueOpen ? null : "overdue" });

  const add = canEdit ? (
    <AddBoardsDialog portfolioId={portfolio.id} boards={addableBoards} />
  ) : null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        className="px-6 py-3 max-sm:px-4"
        kicker={
          <Link
            href="/portfolios"
            className="hover:text-foreground focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2"
          >
            Portfolios /
          </Link>
        }
        title={portfolio.name}
        description={
          portfolio.description ? (
            // On a phone the buttons leave it a narrow column.
            <span className="max-sm:line-clamp-3">{portfolio.description}</span>
          ) : null
        }
        actions={
          canEdit ? (
            <>
              {add}
              <PortfolioMenu
                portfolio={portfolio}
                boardCount={rows.length}
                variant="outline"
                onDeleted={() => router.push("/portfolios")}
              />
            </>
          ) : null
        }
      />
      {rows.length === 0 ? (
        <div className="min-h-0 flex-1 p-6 max-sm:p-4">
          <EmptyState title={canEdit ? "Add the first board" : "No boards yet"}>
            {canEdit
              ? "Its progress, dates and overdue items show up here on their own."
              : "The person who created this portfolio can add boards to it."}
          </EmptyState>
        </div>
      ) : (
        <>
          <PlanningTabs
            label="Portfolio views"
            panelId={PANEL_ID}
            value={tab}
            onChange={(id) =>
              setUrlParams({ view: id === "overview" ? null : id }, "push")
            }
            tabs={[
              { id: "overview", label: "Overview" },
              { id: "boards", label: "Boards", count: rows.length },
              { id: "timeline", label: "Timeline" },
            ]}
          />
          <div
            {...planningPanelProps(PANEL_ID, tab)}
            data-scroll-container
            className="min-h-0 flex-1 overflow-auto px-6 pt-4 pb-10 max-sm:px-4"
          >
            <PortfolioSummary
              rows={rows}
              today={today}
              overdueOpen={overdueOpen}
              overdueId={OVERDUE_ID}
              onToggleOverdue={toggleOverdue}
            />
            {overdueOpen ? (
              <PortfolioOverdue
                id={OVERDUE_ID}
                portfolioId={portfolio.id}
                expected={summarize(rows).overdue}
                today={today}
                onClose={toggleOverdue}
              />
            ) : null}
            <div className="mt-3">
              {tab === "overview" ? (
                <PortfolioOverview
                  rows={rows}
                  today={today}
                  canEdit={canEdit}
                  onOpen={openBoard}
                />
              ) : tab === "boards" ? (
                <PortfolioBoards
                  rows={rows}
                  today={today}
                  canEdit={canEdit}
                  sort={sort}
                  onSort={(s) =>
                    setUrlParams({ sort: s === "health" ? null : s })
                  }
                  onOpen={openBoard}
                />
              ) : (
                <PlanningTimeline
                  heading="Board"
                  rows={timelineRows(rows, today)}
                  today={today}
                  onOpen={openBoard}
                />
              )}
            </div>
          </div>
        </>
      )}
      <BoardPanel
        portfolioId={portfolio.id}
        row={open}
        members={members}
        today={today}
        canEdit={canEdit}
        onClose={() => setUrlParams({ board: null }, "push")}
      />
    </div>
  );
}

function timelineRows(rows: PortfolioRow[], today: string) {
  return rows
    .slice()
    .sort((a, b) =>
      (a.timelineStart ?? NO_DATE).localeCompare(b.timelineStart ?? NO_DATE),
    )
    .map((r) => ({
      id: r.id,
      name: boardName(r),
      sub: [
        endWords(r.timelineEnd, today),
        r.ownerUserId
          ? r.owner
            ? memberLabel(r.owner)
            : UNKNOWN_MEMBER
          : "No owner",
      ]
        .filter(Boolean)
        .join(" · "),
      start: r.timelineStart,
      end: r.timelineEnd,
      progress: boardProgress(r),
      health: boardHealth(r),
    }));
}
