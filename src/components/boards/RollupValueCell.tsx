import {
  cellKey,
  relationLinksForCell,
  timeEntriesForCell,
  type BoardCache,
  type CacheCellValue,
} from "@/lib/boards/cache";
import type { Column, Item } from "@/lib/boards/queries";
import {
  dueISO,
  isDueColumn,
  workStatusOf,
  type BoardWorkRule,
} from "@/lib/boards/overdue";
import {
  fixedPercent,
  isTextualKind,
  rollupCell,
  rollupTimeTracking,
  textualRollup,
} from "@/lib/boards/rollup";
import { relationRollup } from "@/lib/boards/relations";
import { RollupCell } from "@/components/boards/RollupCell";
import { CellRenderer, DateCell } from "@/components/boards/cells";
import { CELL_CENTER } from "@/components/boards/table/shared";
import type { ColumnOption } from "@/lib/validations/boards";

const CELL_CLASS = `flex h-full items-center truncate px-2 ${CELL_CENTER}`;

/**
 * One column's read-only rollup over a set of items — the cell shown for a
 * collapsed parent's subitems and for a collapsed group's items.
 *
 * `nowMs` is the snapshot time for any running time-tracking entry (passed in so
 * the caller controls react-hooks purity); unused for other kinds.
 *
 * Only a collapsed parent supplies its own cell and Work tracking rule.
 * Groups keep their ordinary date spans and filled-cell averages.
 */
export function RollupValueCell({
  col,
  items,
  cellMap,
  cache,
  nowMs,
  parent,
}: {
  col: Column;
  items: Item[];
  cellMap: Map<string, CacheCellValue["value"]>;
  cache: BoardCache;
  nowMs: number;
  parent?: {
    name: string;
    expand?: () => void;
    value: CacheCellValue["value"];
    workRule: BoardWorkRule;
    overdue: boolean;
  };
}) {
  const ownValue = parent?.value;
  if (parent && isDueColumn(parent.workRule, col.id)) {
    const due = dueISO(ownValue);
    if (due) {
      return (
        <div className={CELL_CLASS}>
          <DateCell
            value={{ date: due }}
            settings={{}}
            overdue={parent.overdue}
          />
        </div>
      );
    }
    // No parent deadline: retain the subitems' date span.
  }

  if (col.kind === "time_tracking") {
    const entries = items.flatMap((c) =>
      timeEntriesForCell(cache, c.id, col.id),
    );
    const estimates = items
      .map(
        (c) =>
          (
            cellMap.get(cellKey(c.id, col.id)) as
              { estimateSeconds?: number } | undefined
          )?.estimateSeconds,
      )
      .filter((n): n is number => typeof n === "number");
    return (
      <div className={CELL_CLASS}>
        <RollupCell result={rollupTimeTracking(entries, estimates, nowMs)} />
      </div>
    );
  }

  if (col.kind === "relation") {
    const links = items.flatMap((c) =>
      relationLinksForCell(cache, c.id, col.id),
    );
    return (
      <div className={CELL_CLASS}>
        <span className="text-muted-foreground text-cell">
          {relationRollup(links)}
        </span>
      </div>
    );
  }

  if (col.kind === "mirror") {
    // Mirror has no rollup aggregate in v1 — blank, matching the cell shape.
    return <div className={CELL_CLASS} />;
  }

  // Free-text kinds (text/link/email/phone) can't be summed or averaged. On a
  // collapsed parent (ownValue provided) show the parent's own value, else a
  // count of subitems that carry one — so collapsing doesn't hide information.
  if (ownValue !== undefined && isTextualKind(col.kind)) {
    const subValues = items.map(
      (c) => cellMap.get(cellKey(c.id, col.id)) ?? null,
    );
    const r = textualRollup(ownValue, subValues);
    return (
      <div className={CELL_CLASS}>
        {r.kind === "own" ? (
          <CellRenderer
            kind={col.kind}
            value={ownValue}
            settings={
              (col.settings ?? {}) as Record<string, unknown> & {
                options?: ColumnOption[];
              }
            }
          />
        ) : r.kind === "count" ? (
          <span className="text-muted-foreground text-cell">
            {r.count} {r.count === 1 ? "item" : "items"}
          </span>
        ) : (
          <span className="text-cell" />
        )}
      </div>
    );
  }

  const rule = col.kind === "percent" ? parent?.workRule : undefined;
  const values = items.map((c) => {
    const value = cellMap.get(cellKey(c.id, col.id)) ?? null;
    if (!rule?.statusColumn) return value;
    // Every tracked subitem counts, even before anyone fills the new column.
    const status = cellMap.get(cellKey(c.id, rule.statusColumn.id));
    const percent = fixedPercent(workStatusOf(status, rule), true);
    return percent === null ? (value ?? { percent: 0 }) : { percent };
  });
  const settings = (col.settings ?? {}) as {
    options?: Parameters<typeof rollupCell>[2];
    currency?: string;
  };
  const result = rollupCell(
    col.kind,
    values,
    settings.options,
    settings.currency,
  );
  const summary = (
    <RollupCell result={result} currencySettings={col.settings} />
  );
  if (result.kind === "percent" && parent?.expand) {
    return (
      <button
        type="button"
        className={`${CELL_CLASS} hover:bg-state-hover focus-visible:ring-ring cursor-pointer focus-visible:ring-2 focus-visible:ring-inset`}
        title="Expand to edit subtask progress"
        aria-label={`Expand ${parent.name} to edit subtask progress (${result.average}% average)`}
        onClick={parent.expand}
      >
        {summary}
      </button>
    );
  }
  return <div className={CELL_CLASS}>{summary}</div>;
}
