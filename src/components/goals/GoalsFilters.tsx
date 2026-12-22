import { SearchField } from "@/components/planning/fields";
import { FilterChip } from "@/components/planning/FilterChip";
import { PLAN_HEALTH } from "@/components/planning/health";
import { Select } from "@/components/ui/select";
import { memberLabel } from "@/lib/ui/member-label";
import type { GoalFilters, GoalSort } from "@/lib/goals/view";
import type { GoalNode, GoalStatus, RowOwner } from "@/lib/goals/types";

const STATUSES: GoalStatus[] = ["off_track", "at_risk", "on_track", "done"];
const SORT_LABEL: Record<GoalSort, string> = {
  attention: "Worst first",
  due: "Due date",
  progress: "Progress",
  name: "Name",
};

export function GoalsFilters({
  goals,
  members,
  filters,
  sort,
  onChange,
  onSort,
}: {
  goals: GoalNode[];
  members: RowOwner[];
  filters: GoalFilters;
  sort: GoalSort;
  onChange: (patch: Partial<GoalFilters>) => void;
  onSort: (sort: GoalSort) => void;
}) {
  // Only people who own a goal here: any other choice finds nothing.
  const ownerIds = new Set(goals.map((g) => g.ownerId));
  const owners = members.filter((m) => ownerIds.has(m.userId));
  return (
    <div className="flex flex-wrap items-center gap-2 py-3">
      <SearchField
        label="Search goals"
        value={filters.q}
        onChange={(q) => onChange({ q })}
      />
      <div role="group" aria-label="Status" className="flex flex-wrap gap-1">
        <FilterChip
          pressed={filters.status === "all"}
          onClick={() => onChange({ status: "all" })}
          count={goals.length}
        >
          All
        </FilterChip>
        {STATUSES.map((s) => (
          <FilterChip
            key={s}
            pressed={filters.status === s}
            onClick={() => onChange({ status: s })}
            dot={PLAN_HEALTH[s].bg}
            count={goals.filter((g) => g.status === s).length}
          >
            {PLAN_HEALTH[s].label}
          </FilterChip>
        ))}
      </div>
      <div className="flex min-w-0 items-center gap-2 lg:ml-auto">
        <Select
          aria-label="Owner"
          className="w-40"
          value={filters.owner}
          onChange={(e) => onChange({ owner: e.target.value })}
        >
          <option value="">Any owner</option>
          {owners.map((m) => (
            <option key={m.userId} value={m.userId}>
              {memberLabel(m)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Sort by"
          className="w-34"
          value={sort}
          onChange={(e) => onSort(e.target.value as GoalSort)}
        >
          {(Object.keys(SORT_LABEL) as GoalSort[]).map((k) => (
            <option key={k} value={k}>
              {SORT_LABEL[k]}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
