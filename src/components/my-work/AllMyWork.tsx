"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fireDoneBurst } from "@/components/ui/done-burst";
import { EmptyState } from "@/components/ui/empty-state";
import { Kicker } from "@/components/ui/kicker";
import { Skeleton } from "@/components/ui/skeleton";
import { attempt } from "@/lib/actions/attempt";
import type { ActionResult } from "@/lib/actions/result";
import type { CellUndo } from "@/lib/focus/row-actions-core";
import {
  loadMyWork,
  markMyWorkDone,
  setMyWorkDueDate,
  setMyWorkStatus,
  undoMyWorkChange,
} from "@/lib/my-work/actions";
import { formatDue } from "@/lib/my-work/format";
import {
  DEFAULT_VIEW,
  isFiltered,
  parseWorkView,
  sameView,
  WORK_PAGE,
  workViewParams,
  type WorkGroup,
  type WorkPage,
  type WorkRow as Row,
  type WorkView,
} from "@/lib/my-work/view";
import { setUrlParams } from "@/lib/planning/url-state";
import { cn } from "@/lib/utils";
import { WorkFilters } from "./WorkFilters";
import { WorkRow } from "./WorkRow";

const SEARCH_DELAY_MS = 250;
const count = (n: number) => n.toLocaleString("en-US");

/** How a row looks between an edit and the database's fresh answer. */
type Edit =
  "gone" | Partial<Pick<Row, "status" | "statusOptionId" | "dueDate">>;

type Pages = InfiniteData<WorkPage, number>;
const firstPage = (page: WorkPage): Pages => ({
  pages: [page],
  pageParams: [0],
});

/**
 * "All my work": every open item the person is on, sub-items included.
 *
 * Search, filters and grouping live in the URL and are answered by the
 * database, one request each, because a filter over loaded rows would miss
 * what has not been loaded. Collapsing a group is local.
 *
 * An edit shows at once. Its Server Action revalidates the page, so a new
 * `initial` arrives with the answer; that replaces the first page here, or
 * makes every loaded page read again when there are more.
 */
export function AllMyWork({
  orgId,
  initial,
  initialView,
}: {
  orgId: string;
  /** The first page of `initialView`; null = it could not be read. */
  initial: WorkPage | null;
  initialView: WorkView;
}) {
  const params = useSearchParams();
  const view = parseWorkView((k) => params.get(k));
  const client = useQueryClient();
  const queryKey = ["my-work", orgId, view];
  const q = useInfiniteQuery({
    queryKey,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const res = await loadMyWork({ view, offset: pageParam });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      return last.rows.length === 0 || loaded >= last.total
        ? undefined
        : loaded;
    },
    initialData:
      initial && sameView(view, initialView) ? firstPage(initial) : undefined,
    placeholderData: keepPreviousData,
    // A failed first page is shown at once, not after silent retries.
    retry: false,
  });

  const [edits, setEdits] = useState<ReadonlyMap<string, Edit>>(new Map());
  const edit = (itemId: string, e: Edit | null) =>
    setEdits((m) => {
      const next = new Map(m);
      if (e) next.set(itemId, e);
      else next.delete(itemId);
      return next;
    });
  /** Edits the database has accepted, still shown until a read has them. */
  const saved = useRef(new Set<string>());
  const settle = (done: ReadonlySet<string>) => {
    for (const id of done) saved.current.delete(id);
    setEdits((m) => new Map([...m].filter(([id]) => !done.has(id))));
  };
  /**
   * Read every loaded page again. A failed read keeps the saved edits on
   * screen: dropping them would show a finished item as open.
   */
  const refresh = async () => {
    const done = new Set(saved.current);
    try {
      await client.invalidateQueries(
        { queryKey: ["my-work", orgId] },
        { throwOnError: true },
      );
    } catch {
      return;
    }
    settle(done);
  };

  /** The server page last taken over. Unset on mount, so the first one is
   *  written too: the cache may hold an older list from an earlier visit. */
  const taken = useRef<WorkPage | null | undefined>(undefined);
  useEffect(() => {
    if (taken.current === initial) return;
    const mounting = taken.current === undefined;
    taken.current = initial;
    // Lists of other filters were read before the change.
    client.removeQueries({ queryKey: ["my-work", orgId], type: "inactive" });
    const loaded = client.getQueryData<Pages>(queryKey)?.pages.length ?? 0;
    if (
      initial &&
      sameView(view, initialView) &&
      (mounting || (loaded <= 1 && !q.isFetching))
    ) {
      client.setQueryData(queryKey, firstPage(initial));
      settle(new Set(saved.current));
    } else if (!mounting) {
      // More than one page, or a page on its way that would write the old
      // first page back: read them all again.
      const more = q.isFetchingNextPage;
      void refresh().then(() => {
        if (more) void q.fetchNextPage();
      });
    }
    // Runs for a new server render only; the view it compares is the current one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const [search, setSearch] = useState(view.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The search this component last put in the URL. Any other value came from
   *  outside (Back, the sidebar link), and the box follows it. */
  const [written, setWritten] = useState(view.q);
  const [urlQ, setUrlQ] = useState(view.q);
  if (urlQ !== view.q) {
    setUrlQ(view.q);
    if (view.q !== written) {
      setWritten(view.q);
      setSearch(view.q);
    }
  }
  const cancelSearch = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(() => cancelSearch, []);
  const change = (patch: Partial<WorkView>) => {
    cancelSearch();
    // A chip pressed right after typing keeps what was typed.
    const next = { ...view, q: search.trim(), ...patch };
    setWritten(next.q);
    setUrlParams(workViewParams(next));
  };
  const onSearch = (next: string) => {
    setSearch(next);
    cancelSearch();
    timer.current = setTimeout(() => {
      setWritten(next.trim());
      setUrlParams({ q: next.trim() || null });
    }, SEARCH_DELAY_MS);
  };
  const clearFilters = () => {
    setSearch("");
    change({ ...DEFAULT_VIEW, group: view.group });
  };

  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setClosed((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const heading = useRef<HTMLHeadingElement>(null);

  /** Show the change, write it, and offer Undo or say why it was refused. */
  async function save(
    row: Row,
    shown: Edit,
    write: () => Promise<ActionResult<{ undo: CellUndo }>>,
    done: string,
    failed: string,
  ) {
    const before = taken.current;
    edit(row.itemId, shown);
    const res = await attempt(write());
    if (!res.ok) {
      edit(row.itemId, null);
      toast.error(`${failed} ${res.error}`);
      return;
    }
    saved.current.add(row.itemId);
    // The fresh page usually lands after this. If it was first, ask again, or
    // the row would wait for a read that is already over.
    if (taken.current !== before) void refresh();
    const { undo } = res.data;
    toast.success(done, {
      action: {
        label: "Undo",
        onClick: () => {
          void attempt(undoMyWorkChange(undo)).then((r) => {
            if (r.ok) toast.success(`Undone: ${row.name}`);
            else toast.error(`"${row.name}" was not changed back. ${r.error}`);
          });
        },
      },
    });
  }

  const onDone = (row: Row, el: HTMLElement) => {
    fireDoneBurst(el);
    // The row leaves: keep the keyboard in the list.
    const li = el.closest("li");
    const next = (
      li?.nextElementSibling ?? li?.previousElementSibling
    )?.querySelector<HTMLElement>("button, a");
    (next ?? heading.current)?.focus();
    void save(
      row,
      "gone",
      () => markMyWorkDone({ itemId: row.itemId }),
      `Done: ${row.name}`,
      `"${row.name}" was not marked done.`,
    );
  };

  const pages = q.data?.pages ?? [];
  const last = pages.at(-1);
  // A row that moved between two requests could arrive twice: list it once.
  const rows = [
    ...new Map(
      pages.flatMap((p) => p.rows).map((r) => [r.itemId, r] as const),
    ).values(),
  ];
  const boards = Object.assign(
    {},
    ...pages.map((p) => p.boards),
  ) as WorkPage["boards"];
  // The last page has the newest totals, and may know groups the first did not.
  const groups = [
    ...new Map<string, WorkGroup>(
      [...pages, ...(last ? [last] : [])]
        .flatMap((p) => p.groups)
        .map((g) => [g.key, g]),
    ).values(),
  ];
  // One failed filter must not take away the controls that lead back from it.
  const failed = q.isError && rows.length === 0;
  const filters = (
    <WorkFilters
      search={search}
      onSearch={onSearch}
      view={view}
      page={last}
      onChange={change}
    />
  );
  const nothing = last !== undefined && last.openTotal === 0;

  return (
    <section
      aria-labelledby="all-my-work-h"
      className="mx-auto max-w-[51rem] px-6 pt-8 pb-12 max-sm:px-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
        <h2
          id="all-my-work-h"
          ref={heading}
          tabIndex={-1}
          className="text-base font-semibold tracking-tight outline-none"
        >
          All my work
        </h2>
        {last && !nothing ? (
          <p className="text-muted-foreground text-xs tabular-nums">
            {last.openTotal === 1
              ? "1 open item"
              : `${count(last.openTotal)} open items`}
            {last.subTotal > 0
              ? `, including ${count(last.subTotal)} ${last.subTotal === 1 ? "sub-item" : "sub-items"}`
              : ""}
          </p>
        ) : null}
      </div>

      {nothing ? (
        <div className="pt-3">
          <EmptyState
            title="Nothing assigned to you yet"
            actions={
              <Button asChild variant="outline" size="sm">
                <Link href="/boards">Go to boards</Link>
              </Button>
            }
          >
            When someone assigns you an item on any board, it shows up here,
            sorted by when it is due.
          </EmptyState>
        </div>
      ) : failed ? (
        <>
          {sameView(view, DEFAULT_VIEW) ? null : filters}
          <div
            role="alert"
            className="mt-3 flex flex-col items-start gap-3 rounded-lg border p-4"
          >
            <div>
              <h3 className="text-sm font-semibold">
                Your full list could not be loaded
              </h3>
              <p className="text-muted-foreground text-sm">
                Only this list is missing, so do not read it as having no work.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={q.isFetching}
              onClick={() => void refresh()}
            >
              {q.isFetching ? "Trying…" : "Try again"}
            </Button>
          </div>
        </>
      ) : (
        <>
          {filters}
          {q.isPending ? (
            <div role="status" aria-label="Loading your list">
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <div
              aria-busy={q.isPlaceholderData || undefined}
              className={cn(
                "flex flex-col gap-5 transition-opacity",
                q.isPlaceholderData && "opacity-60",
              )}
            >
              {q.isError ? (
                <p role="alert" className="text-destructive px-1 text-xs">
                  The list could not be updated, so it may be out of date.{" "}
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={() => void refresh()}
                  >
                    Try again
                  </button>
                </p>
              ) : null}
              {rows.length === 0 ? (
                <EmptyState
                  title="Nothing matches"
                  actions={
                    isFiltered(view) ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={clearFilters}
                      >
                        Clear filters
                      </Button>
                    ) : undefined
                  }
                >
                  Try another word or clear the filters.
                </EmptyState>
              ) : null}
              {groups.map((g, i) => {
                const mine = rows.filter((r) => r.groupKey === g.key);
                if (mine.length === 0) return null;
                const shown = mine.filter(
                  (r) => edits.get(r.itemId) !== "gone",
                );
                const total = g.total - (mine.length - shown.length);
                if (total <= 0) return null;
                const open = !closed.has(g.key);
                const listId = `my-work-group-${i}`;
                return (
                  <section key={g.key} aria-label={g.label}>
                    <h3>
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={open ? listId : undefined}
                        onClick={() => toggle(g.key)}
                        className="focus-visible:ring-ring mb-1.5 flex w-full items-center gap-2 rounded-sm px-1 py-0.5 outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
                      >
                        <ChevronRight
                          aria-hidden
                          className={cn(
                            "text-muted-foreground size-3.5 shrink-0 transition-transform",
                            open && "rotate-90",
                          )}
                        />
                        <Kicker
                          className={cn(
                            "truncate",
                            g.key === "overdue" && "text-destructive",
                          )}
                        >
                          {g.label}
                        </Kicker>
                        <span className="text-muted-foreground ml-auto shrink-0 text-xs tabular-nums">
                          {shown.length < total
                            ? `${count(shown.length)} of ${count(total)}`
                            : count(total)}
                        </span>
                      </button>
                    </h3>
                    {open && shown.length > 0 ? (
                      <ul
                        id={listId}
                        className="bg-surface divide-y overflow-hidden rounded-lg border"
                      >
                        {shown.map((r) => {
                          const e = edits.get(r.itemId);
                          return (
                            <WorkRow
                              key={r.itemId}
                              row={e && e !== "gone" ? { ...r, ...e } : r}
                              board={boards[r.boardId]}
                              today={last?.today ?? ""}
                              pending={e !== undefined}
                              onDone={onDone}
                              onStatus={(row, option) =>
                                void save(
                                  row,
                                  {
                                    status: option,
                                    statusOptionId: option.id,
                                  },
                                  () =>
                                    setMyWorkStatus({
                                      itemId: row.itemId,
                                      optionId: option.id,
                                    }),
                                  `Status of "${row.name}" changed to ${option.label}`,
                                  `The status of "${row.name}" was not changed.`,
                                )
                              }
                              onDue={(row, dueDate) =>
                                void save(
                                  row,
                                  { dueDate },
                                  () =>
                                    setMyWorkDueDate({
                                      itemId: row.itemId,
                                      dueDate,
                                    }),
                                  dueDate
                                    ? `"${row.name}" is now due ${formatDue(dueDate)}`
                                    : `Due date of "${row.name}" cleared`,
                                  `The due date of "${row.name}" was not changed.`,
                                )
                              }
                            />
                          );
                        })}
                      </ul>
                    ) : null}
                  </section>
                );
              })}
              {last && last.total > WORK_PAGE ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5">
                  <p
                    aria-live="polite"
                    className="text-muted-foreground text-xs tabular-nums"
                  >
                    {`Showing ${count(rows.length)} of ${count(last.total)}`}
                    {isFiltered(view) ? " that match" : ""}
                  </p>
                  {q.hasNextPage ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={q.isFetchingNextPage}
                      onClick={() => void q.fetchNextPage()}
                    >
                      {q.isFetchingNextPage
                        ? "Loading…"
                        : `Show ${Math.min(WORK_PAGE, last.total - rows.length)} more`}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </>
      )}
    </section>
  );
}
