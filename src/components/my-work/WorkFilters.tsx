"use client";

import { FilterChip } from "@/components/planning/FilterChip";
import { SearchField } from "@/components/planning/fields";
import { Select } from "@/components/ui/select";
import { BUCKET_LABEL } from "@/lib/my-work/bucket";
import {
  WORK_DUE,
  WORK_GROUPINGS,
  type WorkGrouping,
  type WorkPage,
  type WorkView,
} from "@/lib/my-work/view";

const GROUPING_LABEL: Record<WorkGrouping, string> = {
  due: "Group by date",
  board: "Group by board",
  status: "Group by status",
};
/** Option values for the status filter: a label may be any text, even "any". */
const ANY = "any";
const statusValue = (s: string | null) => (s === null ? "none" : `is:${s}`);

export function WorkFilters({
  search,
  onSearch,
  view,
  page,
  onChange,
}: {
  /** What is typed, ahead of `view.q`. */
  search: string;
  onSearch: (q: string) => void;
  view: WorkView;
  page: WorkPage | undefined;
  onChange: (patch: Partial<WorkView>) => void;
}) {
  const counts = page?.counts ?? {};
  const all = Object.values(counts).reduce((n, c) => n + (c ?? 0), 0);
  // A choice that has left the list (its last item was finished) stays
  // selectable while it is the filter, so the control never shows a lie.
  const boards = page?.boardChoices ?? [];
  const lostBoard = view.board && !boards.some((b) => b.id === view.board);
  const statuses = page?.statusChoices ?? [];
  const chosen =
    view.status === null
      ? undefined
      : (statuses.find(
          (s) => (s ?? "").toLowerCase() === view.status?.toLowerCase(),
        ) ??
        (view.status || null));
  const lostStatus = chosen !== undefined && !statuses.includes(chosen);

  return (
    <div className="bg-content-surface @container z-20 -mx-1 flex flex-col gap-2 px-1 py-3 sm:sticky sm:top-0">
      <div className="grid grid-cols-2 items-center gap-2 @xl:flex">
        <SearchField
          label="Search my work"
          value={search}
          onChange={onSearch}
          className="w-full sm:w-full @xl:mr-auto @xl:w-52"
        />
        <Select
          aria-label="Board"
          className="w-full @xl:w-36"
          value={view.board ?? ""}
          onChange={(e) => onChange({ board: e.target.value || null })}
        >
          <option value="">All boards</option>
          {lostBoard ? (
            <option value={view.board ?? ""}>Chosen board</option>
          ) : null}
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Status"
          className="w-full @xl:w-32"
          value={chosen === undefined ? ANY : statusValue(chosen)}
          onChange={(e) => {
            const v = e.target.value;
            onChange({
              status: v === ANY ? null : v === "none" ? "" : v.slice(3),
            });
          }}
        >
          <option value={ANY}>Any status</option>
          {(lostStatus ? [chosen, ...statuses] : statuses).map((s) => (
            <option key={statusValue(s)} value={statusValue(s)}>
              {s ?? "No status"}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Group by"
          className="w-full @xl:w-38"
          value={view.group}
          onChange={(e) => onChange({ group: e.target.value as WorkGrouping })}
        >
          {WORK_GROUPINGS.map((g) => (
            <option key={g} value={g}>
              {GROUPING_LABEL[g]}
            </option>
          ))}
        </Select>
      </div>
      <div
        role="group"
        aria-label="Due"
        className="-m-0.5 flex gap-1 overflow-x-auto p-0.5"
      >
        {WORK_DUE.map((due) => {
          const n = due === "all" ? all : (counts[due] ?? 0);
          // Most people support nothing: no chip for an empty group.
          if (due === "supporting" && n === 0 && view.due !== due) return null;
          return (
            <FilterChip
              key={due}
              pressed={view.due === due}
              onClick={() => onChange({ due })}
              count={page ? n : undefined}
              countClassName={
                due === "overdue" && n > 0 ? "text-destructive" : undefined
              }
            >
              {due === "all" ? "All" : BUCKET_LABEL[due]}
            </FilterChip>
          );
        })}
      </div>
    </div>
  );
}
