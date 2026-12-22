"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  PlanningTabs,
  planningPanelProps,
} from "@/components/planning/PlanningTabs";
import { PlanningTimeline } from "@/components/planning/PlanningTimeline";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { applyGoalPatch } from "@/lib/goals/patch";
import {
  flattenGoals,
  matchGoals,
  pruneGoals,
  sortGoals,
  type GoalFilters,
  type GoalQuick,
  type GoalSort,
} from "@/lib/goals/view";
import { formatDay } from "@/lib/planning/pace";
import { setUrlParams } from "@/lib/planning/url-state";
import { memberLabel, UNKNOWN_MEMBER } from "@/lib/ui/member-label";
import type { GoalLink } from "@/lib/goals/queries";
import type { GoalBoard, GoalNode, RowOwner } from "@/lib/goals/types";
import type { Tables } from "@/types/database.types";
import { GoalDetailDrawer } from "./GoalDetailDrawer";
import { GoalList } from "./GoalList";
import { GoalsFilters } from "./GoalsFilters";
import { GoalsSummary } from "./GoalsSummary";
import { NewGoalDialog } from "./NewGoalDialog";

const PANEL_ID = "goals-panel";
/** Below this many goals, cards and filters are more furniture than help. */
const DASHBOARD_FROM = 3;
const SEARCH_URL_DELAY_MS = 300;

/** Reads a URL value only when it is one this page knows. */
function oneOf<T extends string>(raw: string | null, allowed: readonly T[]) {
  return allowed.find((a) => a === raw) ?? null;
}

/**
 * Client owner of the goals page. Field edits in the panel reconcile the row
 * `updateGoal` returns (0 refetches); structural changes revalidate "/goals",
 * and the new `tree` prop resyncs local state during render. Tab, filters, sort
 * and the open goal live in the URL through the History API, so none of them
 * costs a request.
 */
export function GoalsView({
  tree,
  members,
  boards,
  links,
  today,
  currentUserId,
  activeOrgId,
  orgNames,
  adminOrgIds,
}: {
  tree: GoalNode[];
  members: RowOwner[];
  boards: GoalBoard[];
  links: Record<string, GoalLink[]>;
  today: string;
  currentUserId: string;
  activeOrgId: string;
  orgNames: Record<string, string>;
  adminOrgIds: string[];
}) {
  const [localTree, setLocalTree] = useState(tree);
  const [prevTree, setPrevTree] = useState(tree);
  if (tree !== prevTree) {
    setPrevTree(tree);
    setLocalTree(tree);
  }
  const owners = useMemo(
    () => new Map(members.map((m) => [m.userId, m])),
    [members],
  );
  const onGoalPatched = useCallback(
    (row: Tables<"goals">) =>
      setLocalTree((prev) => applyGoalPatch(prev, row, owners, today)),
    [owners, today],
  );

  const params = useSearchParams();
  const tab = oneOf(params.get("view"), ["timeline"] as const) ?? "list";
  const sort: GoalSort =
    oneOf(params.get("sort"), ["due", "progress", "name"] as const) ??
    "attention";

  // Typing updates the list at once and the URL a moment later: browsers limit
  // how often a page may write to its history.
  const [q, setQ] = useState(params.get("q") ?? "");
  const urlTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelUrlWrite = () => {
    if (urlTimer.current) clearTimeout(urlTimer.current);
  };
  useEffect(() => cancelUrlWrite, []);

  const status =
    oneOf(params.get("status"), [
      "on_track",
      "at_risk",
      "off_track",
      "done",
    ] as const) ?? "all";
  const owner = params.get("owner") ?? "";
  const quick = oneOf(params.get("show"), [
    "attention",
    "due",
    "review",
  ] as const);

  const all = useMemo(() => flattenGoals(localTree), [localTree]);
  const whole = useMemo(() => new Map(all.map((g) => [g.id, g])), [all]);
  const dashboard = all.length >= DASHBOARD_FROM;
  const filters: GoalFilters = useMemo(
    () =>
      // With the filters hidden, a filter left in the URL must not hide goals.
      dashboard
        ? { q, status, owner, quick }
        : { q: "", status: "all", owner: "", quick: null },
    [dashboard, q, status, owner, quick],
  );
  const filtered =
    filters.q.trim() !== "" ||
    filters.status !== "all" ||
    filters.owner !== "" ||
    filters.quick !== null;

  function changeFilters(patch: Partial<GoalFilters>) {
    if (patch.q !== undefined) {
      const next = patch.q;
      setQ(next);
      cancelUrlWrite();
      urlTimer.current = setTimeout(
        () => setUrlParams({ q: next.trim() || null }),
        SEARCH_URL_DELAY_MS,
      );
      return;
    }
    // A status chip and a summary card both choose by status, so picking one
    // releases the other.
    if (patch.status !== undefined)
      setUrlParams({
        status: patch.status === "all" ? null : patch.status,
        show: null,
      });
    if (patch.owner !== undefined) setUrlParams({ owner: patch.owner });
  }
  const showQuick = (next: GoalQuick | null) =>
    setUrlParams({ show: next, status: null });
  function clearFilters() {
    cancelUrlWrite();
    setQ("");
    setUrlParams({ q: null, status: null, owner: null, show: null });
  }
  const openGoal = (id: string) => setUrlParams({ goal: id }, "push");

  const { visible, hit } = useMemo(() => {
    const sorted = sortGoals(localTree, sort);
    if (!filtered) return { visible: sorted, hit: null };
    const ids = matchGoals(sorted, filters, today);
    return { visible: pruneGoals(sorted, ids), hit: ids };
  }, [localTree, sort, filtered, filters, today]);

  const severalOrgs = new Set(localTree.map((g) => g.orgId)).size > 1;
  const shownOrgNames = severalOrgs ? orgNames : null;

  const newGoal = (
    <NewGoalDialog
      members={members}
      // A goal is created in the active organization and counts its boards only.
      boards={boards.filter((b) => b.orgId === activeOrgId)}
      currentUserId={currentUserId}
      today={today}
      // Only worth saying when the page also shows goals from elsewhere.
      orgName={
        Object.keys(orgNames).length > 1 ? orgNames[activeOrgId] : undefined
      }
      onCreated={clearFilters}
    />
  );

  const timelineRows = () => {
    const walk = (goals: GoalNode[], depth: number): [GoalNode, number][] =>
      goals.flatMap((g) => [
        [g, depth] as [GoalNode, number],
        ...walk(g.children, depth + 1),
      ]);
    return walk(visible, 0)
      .filter(([g]) => hit === null || hit.has(g.id))
      .map(([g, depth]) => ({
        id: g.id,
        name: g.name,
        sub: [
          // The date first: a long name is what may be cut off.
          g.dueDate ? `Due ${formatDay(g.dueDate, today)}` : null,
          g.owner ? memberLabel(g.owner) : UNKNOWN_MEMBER,
          depth === 0 ? shownOrgNames?.[g.orgId] : null,
        ]
          .filter(Boolean)
          .join(" · "),
        start: g.startDate,
        end: g.dueDate,
        progress: g.progress,
        health: g.status,
        depth,
      }));
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        className="px-6 py-3 max-sm:px-4"
        kicker="Planning"
        title="Goals"
        description="What we want to reach, how far along it is, and whether it will land on time."
        actions={newGoal}
      />
      {all.length === 0 ? (
        <div className="min-h-0 flex-1 p-6 max-sm:p-4">
          <EmptyState mascot title="Your goals will appear here">
            Set a target and a date. Progress can come from linked boards,
            sub-goals or a number you update.
          </EmptyState>
        </div>
      ) : (
        <>
          <PlanningTabs
            label="Goal views"
            panelId={PANEL_ID}
            value={tab}
            onChange={(id) =>
              setUrlParams({ view: id === "list" ? null : id }, "push")
            }
            tabs={[
              { id: "list", label: "List", count: all.length },
              { id: "timeline", label: "Timeline" },
            ]}
          />
          <div
            {...planningPanelProps(PANEL_ID, tab)}
            data-scroll-container
            className="min-h-0 flex-1 overflow-auto px-6 pt-4 pb-10 max-sm:px-4"
          >
            {dashboard ? (
              <>
                <GoalsSummary
                  goals={all}
                  today={today}
                  quick={quick}
                  onQuick={showQuick}
                />
                <GoalsFilters
                  goals={all}
                  members={members}
                  filters={filters}
                  sort={sort}
                  onChange={changeFilters}
                  onSort={(s) =>
                    setUrlParams({ sort: s === "attention" ? null : s })
                  }
                />
              </>
            ) : null}
            {visible.length === 0 ? (
              <EmptyState
                title="No goals match"
                actions={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                }
              >
                Try another word or clear the filters.
              </EmptyState>
            ) : tab === "timeline" ? (
              <PlanningTimeline
                heading="Goal"
                rows={timelineRows()}
                today={today}
                onOpen={openGoal}
              />
            ) : (
              <GoalList
                tree={visible}
                today={today}
                hit={hit}
                onOpen={openGoal}
                linkCount={(id) => links[id]?.length ?? 0}
                whole={whole}
                orgNames={shownOrgNames}
              />
            )}
          </div>
        </>
      )}
      <GoalDetailDrawer
        tree={localTree}
        members={members}
        boards={boards}
        links={links}
        today={today}
        currentUserId={currentUserId}
        activeOrgId={activeOrgId}
        orgNames={orgNames}
        adminOrgIds={adminOrgIds}
        onGoalPatched={onGoalPatched}
      />
    </div>
  );
}
