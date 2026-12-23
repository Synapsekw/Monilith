"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ColorChip } from "@/components/ui/color-chip";
import { EmptyState } from "@/components/ui/empty-state";
import { statusToneClasses } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";

/** A status/dropdown option, resolved from `columns.settings.options`. */
export type TargetOption = { id: string; label: string; color: string };

/** One classified row, as returned by `classifyColumn`. */
export type PreviewRow = {
  itemId: string;
  itemName: string;
  sourceText: string;
  proposedOptionId: string | null;
};

type RowState = { accepted: boolean; optionId: string | null };

function initialRows(preview: readonly PreviewRow[]): Record<string, RowState> {
  return Object.fromEntries(
    preview.map((row) => [
      row.itemId,
      {
        accepted: row.proposedOptionId != null,
        optionId: row.proposedOptionId,
      },
    ]),
  );
}

/**
 * Preview-and-apply grid for Smart Fill: one row per classified item, an
 * accept checkbox (on by default when the AI proposed a match), and a select
 * to override or clear the proposed option. Purely client state — the parent
 * ({@link SmartFillDialog}) owns the actual `applyColumnFill` call and passes
 * it in as `onApply`, receiving only the accepted `{itemId, optionId}` rows.
 */
export function SmartFillGrid({
  preview,
  options,
  warnings = [],
  applying = false,
  applyError = null,
  onApply,
  onBack,
}: {
  preview: PreviewRow[];
  options: TargetOption[];
  warnings?: string[];
  applying?: boolean;
  applyError?: string | null;
  onApply: (assignments: { itemId: string; optionId: string }[]) => void;
  onBack: () => void;
}) {
  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    initialRows(preview),
  );

  const optionById = useMemo(
    () => new Map(options.map((o) => [o.id, o])),
    [options],
  );

  const accepted = Object.entries(rows).filter(
    ([, r]) => r.accepted && r.optionId,
  );

  function toggle(itemId: string, checked: boolean) {
    setRows((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], accepted: checked },
    }));
  }

  function setOption(itemId: string, optionId: string) {
    setRows((prev) => ({
      ...prev,
      [itemId]: { accepted: optionId !== "", optionId: optionId || null },
    }));
  }

  function apply() {
    onApply(
      accepted.map(([itemId, r]) => ({
        itemId,
        optionId: r.optionId as string,
      })),
    );
  }

  if (preview.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState variant="inline">
          Nothing to classify — every row was empty or unresolved.
        </EmptyState>
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="@container flex min-w-0 flex-col gap-3 [overflow-wrap:anywhere]">
      {warnings.length > 0 ? (
        <ul
          className={cn(
            "flex flex-col gap-1 rounded-md px-3 py-2 text-xs",
            statusToneClasses("yellow", "soft"),
          )}
        >
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      ) : null}

      <div className="max-h-[min(24rem,50dvh)] overflow-y-auto rounded-md border">
        <table className="w-full table-fixed border-collapse text-sm @max-xl:block">
          <thead className="@max-xl:sr-only">
            <tr className="bg-surface-muted border-b">
              <th className="w-8 px-2 py-2 pointer-coarse:w-11" aria-hidden />
              <th className="px-2 py-2 text-left font-medium">Item</th>
              <th className="px-2 py-2 text-left font-medium">Source text</th>
              <th className="px-2 py-2 text-left font-medium">
                Proposed value
              </th>
            </tr>
          </thead>
          <tbody className="@max-xl:block">
            {preview.map((row) => {
              const state = rows[row.itemId] ?? {
                accepted: false,
                optionId: null,
              };
              const option = state.optionId
                ? optionById.get(state.optionId)
                : undefined;
              return (
                <tr
                  key={row.itemId}
                  className="border-b last:border-0 @max-xl:grid @max-xl:grid-cols-[auto_minmax(0,1fr)]"
                >
                  <td className="px-2 py-1.5 align-top @max-xl:row-span-3 pointer-coarse:px-0">
                    <label className="inline-flex items-center justify-center pointer-coarse:size-11">
                      <input
                        type="checkbox"
                        aria-label={`Accept ${row.itemName}`}
                        checked={state.accepted}
                        disabled={applying || !state.optionId}
                        onChange={(e) => toggle(row.itemId, e.target.checked)}
                        className="border-input accent-primary size-3.5 shrink-0 rounded-sm pointer-coarse:size-5"
                      />
                    </label>
                  </td>
                  <td className="text-foreground px-2 py-1.5 align-top">
                    {row.itemName}
                  </td>
                  <td className="text-muted-foreground px-2 py-1.5 align-top">
                    {row.sourceText}
                  </td>
                  <td className="px-2 py-1.5 align-top">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      {option ? (
                        <ColorChip
                          className="whitespace-normal"
                          color={option.color}
                        >
                          {option.label}
                        </ColorChip>
                      ) : (
                        <span className="text-muted-foreground text-xs">
                          No match
                        </span>
                      )}
                      <Select
                        density="sm"
                        aria-label={`Value for ${row.itemName}`}
                        disabled={applying}
                        value={state.optionId ?? ""}
                        onChange={(e) => setOption(row.itemId, e.target.value)}
                      >
                        <option value="">— none —</option>
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {applyError ? (
        <p role="alert" className="text-destructive text-sm">
          {applyError}
        </p>
      ) : null}

      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={applying}
        >
          Back
        </Button>
        <Button
          type="button"
          onClick={apply}
          disabled={accepted.length === 0 || applying}
        >
          {applying ? "Applying…" : `Apply ${accepted.length}`}
        </Button>
      </div>
    </div>
  );
}
