"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import {
  IMPORTABLE_KINDS,
  type ImportableKind,
  type ParsedTable,
} from "@/lib/boards/spreadsheet/types";
import {
  isKindCompatible,
  missingOptionLabels,
  type BoardColumnRef,
} from "@/lib/boards/spreadsheet/match-columns";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { statusToneClasses } from "@/components/ui/status-pill";
import type { ColumnState, SheetState } from "./import-wizard-state";
import { Select } from "@/components/ui/select";

const MAX_VISIBLE_ROWS = 100;

const ROLE_LABEL: Record<ColumnState["role"], string> = {
  name: "Item name",
  group: "Group",
  data: "Data",
};

/** Sentinel `<option>` values for the "existing" mode target select — the
 * board's real column ids are the only other possible values. */
const CREATE_TARGET = "create";
const SKIP_TARGET = "skip";

export function MappingGrid({
  grid,
  state,
  table,
  invalid,
  onStateChange,
  mode = "new",
  boardColumns,
}: {
  grid: string[][];
  state: SheetState;
  table: ParsedTable;
  invalid: Map<number, number[]>;
  onStateChange: (next: SheetState) => void;
  mode?: "new" | "existing";
  /** The existing board's columns to target/match against. Only meaningful
   * when `mode === "existing"`. */
  boardColumns?: BoardColumnRef[];
}) {
  void grid; // reserved for future preview affordances; the rendered rows come from `table`

  const visibleRows = table.rows.slice(0, MAX_VISIBLE_ROWS);
  const truncated = table.rows.length > MAX_VISIBLE_ROWS;

  // Per-column tally of non-empty cells that won't parse under the column's
  // kind — these would otherwise be dropped from the payload with no signal.
  // Computed over the FULL table (via `invalid`), not just the visible slice,
  // so the header count is honest even when rows are truncated below.
  const invalidCountByColumn = useMemo(() => {
    const counts = new Map<number, number>();
    for (const offenders of invalid.values()) {
      for (const sourceIndex of offenders) {
        counts.set(sourceIndex, (counts.get(sourceIndex) ?? 0) + 1);
      }
    }
    return counts;
  }, [invalid]);

  function updateColumn(index: number, patch: Partial<ColumnState>) {
    const columns = state.columns.map((c, i) =>
      i === index ? { ...c, ...patch } : c,
    );
    onStateChange({ ...state, columns });
  }

  /** Demote a column back to a regular data column, restoring its frozen
   * detected kind. In existing mode a data column must carry an explicit
   * target (the commit Zod schema rejects `null`), so a column that never had
   * one (it was structural at derive time) defaults to "create". */
  function demoteToData(c: ColumnState): ColumnState {
    return {
      ...c,
      role: "data",
      kind: c.detectedKind,
      target: mode === "existing" && c.target === null ? "create" : c.target,
    };
  }

  function setRole(index: number, role: ColumnState["role"]) {
    const columns = state.columns.map((c) => ({ ...c }));

    // Reassigning a structural role demotes whoever currently holds it back
    // to a regular data column.
    if (role !== "data") {
      const prevIndex = columns.findIndex(
        (c, i) => c.role === role && i !== index,
      );
      if (prevIndex !== -1) {
        columns[prevIndex] = demoteToData(columns[prevIndex]);
      }
    }

    columns[index] =
      role === "data"
        ? demoteToData(columns[index])
        : { ...columns[index], role, kind: "text" };

    onStateChange({ ...state, columns });
  }

  function toggleRow(gridIndex: number) {
    const isExcluded = state.excluded.includes(gridIndex);
    const excluded = isExcluded
      ? state.excluded.filter((r) => r !== gridIndex)
      : [...state.excluded, gridIndex];
    onStateChange({ ...state, excluded });
  }

  function setTarget(index: number, value: string) {
    const target: ColumnState["target"] =
      value === CREATE_TARGET
        ? "create"
        : value === SKIP_TARGET
          ? "skip"
          : { columnId: value };
    updateColumn(index, { target });
  }

  /** The board column a `{ columnId }` target resolves to, or undefined for
   * "create"/"skip"/null targets. Existing-mode only. */
  function matchedBoardColumn(col: ColumnState): BoardColumnRef | undefined {
    if (!col.target || typeof col.target !== "object") return undefined;
    const columnId = col.target.columnId;
    return boardColumns?.find((bc) => bc.id === columnId);
  }

  /** Missing status/dropdown option labels for a mapped target, computed over
   * every parsed row (not just the visible slice) — an empty array when the
   * column isn't mapped to a status/dropdown board column. */
  function missingLabelsFor(col: ColumnState): string[] {
    const target = matchedBoardColumn(col);
    if (!target || (target.kind !== "status" && target.kind !== "dropdown")) {
      return [];
    }
    const values = table.rows.map((row) => row[col.sourceIndex] ?? "");
    return missingOptionLabels(values, target.kind, target);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="bg-surface-muted border-b">
              <th className="w-8 px-2 py-2" aria-hidden />
              {state.columns.map((col, i) => {
                const target = matchedBoardColumn(col);
                const isMappedTarget = Boolean(target);
                const missingLabels = missingLabelsFor(col);
                const effectiveKind = target ? target.kind : col.kind;
                const compatibleBoardColumns =
                  mode === "existing"
                    ? (boardColumns ?? []).filter((bc) =>
                        isKindCompatible(col.kind, bc.kind),
                      )
                    : [];
                const targetValue =
                  col.target === "create" || col.target == null
                    ? CREATE_TARGET
                    : col.target === "skip"
                      ? SKIP_TARGET
                      : col.target.columnId;

                return (
                  <th
                    key={col.sourceIndex}
                    className={cn(
                      "min-w-44 px-2 py-2 text-left align-top font-medium",
                      !col.include && "opacity-50",
                    )}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <label className="grid shrink-0 cursor-pointer place-items-center pointer-coarse:size-11">
                          <input
                            type="checkbox"
                            aria-label={`Include ${col.name}`}
                            checked={col.include}
                            onChange={(e) =>
                              updateColumn(i, { include: e.target.checked })
                            }
                            className="border-input accent-primary size-3.5 shrink-0 rounded-sm"
                          />
                        </label>
                        <Input
                          value={col.name}
                          onChange={(e) =>
                            updateColumn(i, { name: e.target.value })
                          }
                          className="h-7 text-xs font-normal"
                        />
                      </div>
                      {missingLabels.length > 0 ? (
                        <span
                          className={cn(
                            "text-2xs w-fit rounded-md px-1.5 py-0.5 font-medium",
                            statusToneClasses("blue", "soft"),
                          )}
                        >
                          +{missingLabels.length} new options
                        </span>
                      ) : null}
                      {(invalidCountByColumn.get(col.sourceIndex) ?? 0) > 0 ? (
                        <span
                          className={cn(
                            "text-2xs w-fit rounded-md px-1.5 py-0.5 font-medium",
                            statusToneClasses("yellow", "soft"),
                          )}
                          title={`These cells can't be parsed as ${effectiveKind} and will import empty`}
                        >
                          {invalidCountByColumn.get(col.sourceIndex)} won&apos;t
                          import
                        </span>
                      ) : null}
                      <Select
                        density="sm"
                        aria-label={`Column type for ${col.name}`}
                        value={effectiveKind}
                        disabled={col.role !== "data" || isMappedTarget}
                        title={
                          isMappedTarget
                            ? "Type comes from the board column"
                            : undefined
                        }
                        onChange={(e) =>
                          updateColumn(i, {
                            kind: e.target.value as ImportableKind,
                          })
                        }
                        className="w-full font-normal"
                      >
                        {IMPORTABLE_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </Select>
                      {mode === "existing" && col.role === "data" ? (
                        <Select
                          density="sm"
                          aria-label={`Target for ${col.name}`}
                          value={targetValue}
                          onChange={(e) => setTarget(i, e.target.value)}
                          className="w-full font-normal"
                        >
                          <option value={CREATE_TARGET}>
                            Create new column
                          </option>
                          <option value={SKIP_TARGET}>Skip</option>
                          {compatibleBoardColumns.map((bc) => (
                            <option key={bc.id} value={bc.id}>
                              {bc.name}
                            </option>
                          ))}
                        </Select>
                      ) : null}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-muted-foreground h-6 w-full justify-between px-1.5 text-xs font-normal"
                          >
                            {ROLE_LABEL[col.role]}
                            <ChevronDown className="size-3" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onSelect={() => setRole(i, "name")}>
                            Use as item name
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setRole(i, "data")}>
                            Regular column
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, r) => {
              const gridIndex = table.rowIndices[r];
              const offenders = invalid.get(gridIndex);
              return (
                <tr key={gridIndex} className="border-b last:border-0">
                  <td className="px-2 py-1.5 align-top">
                    <label className="grid shrink-0 cursor-pointer place-items-center pointer-coarse:size-11">
                      <input
                        type="checkbox"
                        aria-label={`Include row ${gridIndex + 1}`}
                        checked={!state.excluded.includes(gridIndex)}
                        onChange={() => toggleRow(gridIndex)}
                        className="border-input accent-primary size-3.5 shrink-0 rounded-sm"
                      />
                    </label>
                  </td>
                  {state.columns.map((col) => {
                    const isInvalid = offenders?.includes(col.sourceIndex);
                    return (
                      <td
                        key={col.sourceIndex}
                        title={
                          isInvalid
                            ? `Can't parse as ${col.kind} — will import empty`
                            : undefined
                        }
                        className={cn(
                          "text-foreground px-2 py-1.5 align-top",
                          !col.include && "opacity-50",
                          isInvalid && statusToneClasses("yellow", "soft"),
                        )}
                      >
                        {row[col.sourceIndex]}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {truncated ? (
        <p className="text-muted-foreground text-xs">
          Showing first {MAX_VISIBLE_ROWS} of {table.rows.length} rows
        </p>
      ) : null}
    </div>
  );
}
