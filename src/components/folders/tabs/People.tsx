"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getFolderWorkload } from "@/lib/folders/actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Kicker } from "@/components/ui/kicker";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  OVERLOAD_THRESHOLD,
  WorkloadBars,
  type WorkloadPerson,
} from "@/components/folders/charts/WorkloadBars";
import { labelInitials, memberLabel } from "@/lib/ui/member-label";
import type { FolderMember, WorkloadRow } from "@/lib/folders/types";

export const workloadKey = (folderId: string) =>
  ["folder-workload", folderId] as const;

/** What both workload readers (this tab, the Overview panel) keep in the
 *  shared query: the rows, and whether a row cap cut them. */
export type WorkloadData = { rows: WorkloadRow[]; capped: boolean };

export async function fetchWorkload(folderId: string): Promise<WorkloadData> {
  const res = await getFolderWorkload({ folderId });
  if (!res.ok) throw new Error(res.error);
  return { rows: res.data, capped: res.capped === true };
}

/** Said wherever workload is shown and the read was cut by a row cap. */
export function WorkloadCapNotice({ rows }: { rows: number }) {
  return (
    <p
      role="status"
      data-testid="workload-capped"
      className="text-muted-foreground text-xs"
    >
      This folder has more people, boards and stages than one read returns. Only
      the first {rows.toLocaleString("en-US")} rows are counted here, so these
      totals are incomplete.
    </p>
  );
}

/** True when a workload row is inside the stage and board filters. */
export function inWorkloadScope(
  r: WorkloadRow,
  stage: string | null,
  board: string | null = null,
): boolean {
  return (
    (stage === null || r.stageKey === stage) &&
    (board === null || r.boardId === board)
  );
}

/** Per-person totals for the selected stage and board; the null (unassigned)
 *  row is excluded. Filtering is client-side over the cached rows. */
export function peopleFromWorkload(
  rows: WorkloadRow[],
  stage: string | null,
  members: FolderMember[],
  board: string | null = null,
): WorkloadPerson[] {
  const byId = new Map(members.map((m) => [m.userId, m]));
  const acc = new Map<string, WorkloadPerson>();
  for (const r of rows) {
    if (r.userId === null) continue;
    if (!inWorkloadScope(r, stage, board)) continue;
    const m = byId.get(r.userId);
    const cur = acc.get(r.userId) ?? {
      userId: r.userId,
      name: memberLabel(m ?? { fullName: null }),
      avatarUrl: m?.avatarUrl ?? null,
      open: 0,
      overdue: 0,
    };
    cur.open += r.open;
    cur.overdue += r.overdue;
    acc.set(r.userId, cur);
  }
  return [...acc.values()].sort(
    (a, b) => b.open - a.open || a.name.localeCompare(b.name),
  );
}

/**
 * Spec §6: folder_workload is fetched ONCE on first open (Server Action →
 * TanStack Query, staleTime 60 s); stage and board switches re-derive from
 * the cache.
 */
export function PeopleTab({
  folderId,
  stage,
  board = null,
  members,
  onWorkload,
}: {
  folderId: string;
  stage: string | null;
  /** The active board filter; applied to every section here. */
  board?: string | null;
  members: FolderMember[];
  onWorkload: (rows: WorkloadRow[]) => void;
}) {
  const q = useQuery({
    queryKey: workloadKey(folderId),
    queryFn: () => fetchWorkload(folderId),
    staleTime: 60_000,
  });
  useEffect(() => {
    if (q.data) onWorkload(q.data.rows);
  }, [q.data, onWorkload]);

  if (q.isPending) return <Skeleton className="h-40 w-full" />;
  if (q.isError)
    return (
      <EmptyState variant="inline">
        Couldn&apos;t load workload. {q.error.message}
      </EmptyState>
    );

  const rows = q.data.rows;
  const people = peopleFromWorkload(rows, stage, members, board);
  const byId = new Map(members.map((m) => [m.userId, m]));
  const owns = new Map<
    string,
    { boards: Set<string>; open: number; overdue: number }
  >();
  for (const r of rows) {
    if (r.userId === null) continue;
    if (!inWorkloadScope(r, stage, board)) continue;
    const cur = owns.get(r.userId) ?? {
      boards: new Set<string>(),
      open: 0,
      overdue: 0,
    };
    cur.boards.add(r.boardName);
    cur.open += r.open;
    cur.overdue += r.overdue;
    owns.set(r.userId, cur);
  }
  const unassigned = rows.filter(
    (r) => r.userId === null && inWorkloadScope(r, stage, board),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section
        data-testid="workload-section"
        className="bg-surface flex flex-col gap-3 rounded-lg border p-4 lg:col-span-2"
      >
        <div>
          <Kicker>01</Kicker>
          <h2 className="text-sm font-semibold">Workload</h2>
          <p className="text-muted-foreground text-xs">
            Open items per person · late share in red · flagged over{" "}
            {OVERLOAD_THRESHOLD}
          </p>
        </div>
        <WorkloadBars people={people} stage={stage} />
        {q.data.capped ? <WorkloadCapNotice rows={rows.length} /> : null}
      </section>
      <section
        data-testid="owners-section"
        className="bg-surface flex flex-col gap-3 rounded-lg border p-4"
      >
        <div>
          <Kicker>02</Kicker>
          <h2 className="text-sm font-semibold">Who owns what</h2>
        </div>
        {owns.size === 0 ? (
          <EmptyState variant="inline">No owners yet.</EmptyState>
        ) : (
          <ul className="divide-y text-xs">
            {[...owns.entries()].map(([userId, o]) => {
              const name = memberLabel(byId.get(userId) ?? { fullName: null });
              const boards = [...o.boards].sort().join(", ");
              return (
                <li key={userId} className="flex items-center gap-2 py-2">
                  <Avatar className="size-6 shrink-0">
                    <AvatarFallback className="text-2xs">
                      {labelInitials(name) || "?"}
                    </AvatarFallback>
                  </Avatar>
                  <span
                    title={name}
                    className="w-28 shrink-0 truncate font-medium"
                  >
                    {name}
                  </span>
                  <span className="text-muted-foreground min-w-0 flex-1 truncate">
                    {boards}
                  </span>
                  <span className="font-mono tabular-nums">
                    {o.open} open · {o.overdue} overdue
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="bg-surface flex flex-col gap-3 rounded-lg border p-4">
        <div>
          <Kicker>03</Kicker>
          <h2 className="text-sm font-semibold">Unassigned</h2>
        </div>
        {unassigned.length === 0 ? (
          <EmptyState variant="inline">
            Every open item has an owner.
          </EmptyState>
        ) : (
          <ul className="divide-y text-xs">
            {unassigned.map((r) => (
              <li key={`${r.boardId}:${r.stageKey}`} className="py-2">
                <Link
                  href={`/boards/${r.boardId}`}
                  className="hover:text-foreground inline-flex items-center font-medium pointer-coarse:min-h-11"
                >
                  Unassigned · {r.open} open · {r.boardName} · {r.stageName}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
