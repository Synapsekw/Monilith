"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { daysBetween, plural } from "@/lib/planning/pace";
import { getPortfolioOverdueItems } from "@/lib/portfolios/actions";

export const OVERDUE_PAGE = 50;

/**
 * The items behind the overdue number, opened in place. Nothing is read until
 * this mounts; then one page per request. The database counts the card and the
 * list with one rule, so they differ only if the boards changed meanwhile, and
 * then the list says so.
 */
export function PortfolioOverdue({
  id,
  portfolioId,
  expected,
  today,
  onClose,
}: {
  id: string;
  portfolioId: string;
  /** The number on the card. */
  expected: number;
  today: string;
  onClose: () => void;
}) {
  const q = useInfiniteQuery({
    // The card's number is part of the key: when it changes, so does the list.
    queryKey: ["portfolio-overdue", portfolioId, expected],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const res = await getPortfolioOverdueItems({
        portfolioId,
        limit: OVERDUE_PAGE,
        offset: pageParam,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      return last.rows.length === 0 || loaded >= last.total
        ? undefined
        : loaded;
    },
    staleTime: 60_000,
  });
  // An item that moved between two requests could arrive twice: keep the first.
  const rows = [
    ...new Map(
      (q.data?.pages ?? [])
        .flatMap((p) => p.rows)
        .map((r) => [r.itemId, r] as const),
    ).values(),
  ];
  const total = q.data?.pages.at(-1)?.total ?? 0;

  return (
    <section
      id={id}
      aria-label="Overdue items"
      className="bg-surface animate-fadein mt-3 rounded-lg border p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Overdue items</h2>
          <p className="text-muted-foreground text-xs">
            Top-level items only. Sub-items are not counted here.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-11"
          aria-label="Close the list"
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      {q.isPending ? (
        <div role="status" aria-label="Loading overdue items" className="mt-2">
          <Skeleton className="h-32 w-full" />
        </div>
      ) : q.isError && rows.length === 0 ? (
        <div role="alert" className="mt-2 flex flex-col items-start gap-2">
          <p className="text-sm">
            The list could not be loaded. {q.error.message}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void q.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState variant="inline">Nothing is overdue right now.</EmptyState>
      ) : (
        <>
          <ul className="mt-2 divide-y">
            {rows.map((r) => (
              <li
                key={r.itemId}
                className="hover:bg-state-hover relative flex items-center gap-3 rounded-sm px-1 py-2 text-xs transition-colors pointer-coarse:min-h-11"
              >
                <Link
                  href={`/boards/${r.boardId}?item=${r.itemId}`}
                  prefetch={false}
                  className="focus-visible:ring-ring min-w-0 flex-1 truncate rounded-sm font-medium outline-none after:absolute after:inset-0 focus-visible:ring-2"
                >
                  {r.itemName || "Untitled item"}
                </Link>
                <span className="text-muted-foreground max-w-[40%] truncate">
                  {r.boardName}
                </span>
                <span className="text-destructive shrink-0 tabular-nums">
                  {plural(daysBetween(r.dueOn, today), "day")} late
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground text-xs" aria-live="polite">
              Showing {rows.length} of {total}.
              {total !== expected
                ? ` The card says ${expected}: a board changed after this page loaded. Reload to update it.`
                : ""}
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
                  : `Show ${Math.min(OVERDUE_PAGE, total - rows.length)} more`}
              </Button>
            ) : null}
          </div>
          {q.isError ? (
            <p role="alert" className="text-destructive text-xs">
              More items could not be loaded. {q.error.message}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
