"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SearchField } from "@/components/planning/fields";
import { PaceLegend } from "@/components/planning/PaceBar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { setUrlParams } from "@/lib/planning/url-state";
import {
  PORTFOLIO_SORTS,
  searchPortfolios,
  sortPortfolios,
  type PortfolioListEntry,
  type PortfolioSort,
} from "@/lib/portfolios/view";
import { NewPortfolioDialog } from "./NewPortfolioDialog";
import { PortfolioCard } from "./PortfolioCard";
import { PortfoliosSummary } from "./PortfoliosSummary";

/** Up to this many portfolios, totals and search are more furniture than help. */
const DASHBOARD_FROM = 3;
const SEARCH_URL_DELAY_MS = 300;
const SORT_LABEL: Record<PortfolioSort, string> = {
  attention: "Worst first",
  end: "End date",
  name: "Name",
};

/** The Portfolios index. Search and sort work on loaded data: no requests. */
export function PortfoliosView({
  portfolios,
  boards,
  today,
  activeOrgId,
  orgNames,
}: {
  portfolios: PortfolioListEntry[];
  /** Boards a new portfolio may start with. */
  boards: { id: string; name: string }[];
  today: string;
  activeOrgId: string;
  orgNames: Record<string, string>;
}) {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const urlTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelUrlWrite = () => {
    if (urlTimer.current) clearTimeout(urlTimer.current);
  };
  useEffect(() => cancelUrlWrite, []);
  function search(next: string) {
    setQ(next);
    cancelUrlWrite();
    // Browsers limit how often a page may write to its history.
    urlTimer.current = setTimeout(
      () => setUrlParams({ q: next.trim() || null }),
      SEARCH_URL_DELAY_MS,
    );
  }
  function clearSearch() {
    cancelUrlWrite();
    setQ("");
    setUrlParams({ q: null });
  }

  const sort =
    PORTFOLIO_SORTS.find((s) => s === params.get("sort")) ?? "attention";
  const dashboard = portfolios.length >= DASHBOARD_FROM;
  const shown = useMemo(
    () =>
      sortPortfolios(
        // With the search field hidden, a word left in the URL must not filter.
        dashboard ? searchPortfolios(portfolios, q) : portfolios,
        sort,
      ),
    [portfolios, dashboard, q, sort],
  );
  const severalOrgs = new Set(portfolios.map((p) => p.orgId)).size > 1;

  const create = (
    <NewPortfolioDialog
      boards={boards}
      orgName={
        Object.keys(orgNames).length > 1 ? orgNames[activeOrgId] : undefined
      }
    />
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        className="px-6 py-3 max-sm:px-4"
        kicker="Planning"
        title="Portfolios"
        description="Groups of boards, side by side: which are on track, and which need you."
        actions={create}
      />
      <div
        data-scroll-container
        className="min-h-0 flex-1 overflow-auto px-6 pt-1 pb-10 max-sm:px-4"
      >
        {portfolios.length === 0 ? (
          <EmptyState mascot title="Your portfolios will appear here">
            Group related boards to follow their health, dates and budget in one
            place.
          </EmptyState>
        ) : (
          <>
            {dashboard ? (
              <>
                <PortfoliosSummary portfolios={portfolios} today={today} />
                <div className="flex flex-wrap items-center gap-2 py-3">
                  <SearchField
                    label="Search portfolios or boards"
                    value={q}
                    onChange={search}
                  />
                  <Select
                    aria-label="Sort by"
                    className="w-34 sm:ml-auto"
                    value={sort}
                    onChange={(e) =>
                      setUrlParams({
                        sort:
                          e.target.value === "attention"
                            ? null
                            : e.target.value,
                      })
                    }
                  >
                    {PORTFOLIO_SORTS.map((s) => (
                      <option key={s} value={s}>
                        {SORT_LABEL[s]}
                      </option>
                    ))}
                  </Select>
                </div>
              </>
            ) : null}
            {shown.length === 0 ? (
              <EmptyState
                title="No portfolios match"
                actions={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={clearSearch}
                  >
                    Clear search
                  </Button>
                }
              >
                Try the name of a portfolio or one of its boards.
              </EmptyState>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                  {shown.map((p) => (
                    <PortfolioCard
                      key={p.id}
                      portfolio={p}
                      today={today}
                      orgName={severalOrgs ? (orgNames[p.orgId] ?? null) : null}
                    />
                  ))}
                </div>
                <PaceLegend className="mt-4" />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
