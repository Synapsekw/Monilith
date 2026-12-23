"use client";

import { ChevronDown, Plus } from "lucide-react";
import { aggregate, type AggregateResult } from "@/lib/boards/aggregation";
import type {
  AggregationId,
  ColumnKind,
  ColumnOption,
} from "@/lib/validations/boards";
import { CurrencyAmount } from "@/components/boards/CurrencyAmount";
import { PercentBar } from "@/components/boards/cells";
import { Kicker } from "@/components/ui/kicker";
import { formatDuration } from "@/lib/boards/time-format";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Short human labels for each aggregation, shown in the picker + as a prefix. */
const AGGREGATION_LABEL: Record<AggregationId, string> = {
  count: "Count",
  count_filled: "Filled",
  count_empty: "Empty",
  count_unique: "Unique",
  sum: "Sum",
  avg: "Average",
  min: "Min",
  max: "Max",
  distribution: "Distribution",
  checked_total: "Checked",
  percent_checked: "% Checked",
  date_range: "Range",
  earliest: "Earliest",
  latest: "Latest",
  total_tracked: "Total",
  total_over_estimate: "Total / Est.",
};

// Pin the locale (do NOT pass `undefined`): the default locale differs between
// the Node server (en-US) and the user's browser, so `undefined` renders
// "Jan 1" on the server and "1 Jan" on the client → hydration mismatch. "en-US"
// is the convention used across the board date formatters (Gantt/Calendar/…).
function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

/** How loudly a summary value reads. `quiet` is for per-group rows, which sit
 *  under the Board Total; `strong` is the Board Total itself. */
export type FooterTone = "default" | "quiet" | "strong";

// Joined with a template string, never cn(): tailwind-merge does not know the
// custom `text-cell` size and would drop `text-foreground` as a conflicting
// text colour (same trap as TimeTrackingCell / GroupHeaderRow).
const VALUE_TONE: Record<FooterTone, string> = {
  default: "text-foreground text-xs font-medium",
  quiet: "text-muted-foreground text-xs font-medium",
  strong: "text-foreground text-cell font-semibold",
};

/** Pure presentational renderer for a computed footer aggregate.
 *  `dirhamSign` is the column's AED display flag (absent = default ON) —
 *  only consulted when the result carries the currency style. */
export function FooterValue({
  result,
  dirhamSign,
  tone = "default",
}: {
  result: AggregateResult;
  dirhamSign?: boolean;
  tone?: FooterTone;
}) {
  const valueClass = VALUE_TONE[tone];
  switch (result.kind) {
    case "empty":
      return null;
    case "number":
      // A percent summary mirrors the cell: colorized fill bar + "%" label
      // (PercentBar is the shared primitive the leaf cell + rollup use).
      if (result.style === "percent") {
        return <PercentBar percent={result.value} />;
      }
      return (
        <span className={`${valueClass} tabular-nums`}>
          {result.style === "currency" && result.currency ? (
            <CurrencyAmount
              amount={result.value}
              settings={{ currency: result.currency, dirham_sign: dirhamSign }}
            />
          ) : (
            result.value
          )}
        </span>
      );
    case "checkbox":
      return (
        <span className={`${valueClass} tabular-nums`}>
          {result.checked}/{result.total}
        </span>
      );
    case "date":
      return <span className={valueClass}>{fmtDate(result.date)}</span>;
    case "dateSpan":
      return (
        <span className={valueClass}>
          {fmtDate(result.start)}
          {result.end !== result.start ? ` – ${fmtDate(result.end)}` : ""}
        </span>
      );
    case "duration":
      return (
        <span className={`${valueClass} tabular-nums`}>
          {formatDuration(result.totalSecs)}
          {result.estimateSecs
            ? ` / ${formatDuration(result.estimateSecs)}`
            : ""}
        </span>
      );
    case "distribution":
      return (
        <span
          role="img"
          aria-label={result.segments
            .map((s) => `${s.label}: ${s.count}`)
            .join(", ")}
          className="flex h-2 w-full max-w-[120px] items-center overflow-hidden rounded-full"
        >
          {result.segments.map((s) => (
            <span
              key={s.id}
              title={`${s.label}: ${s.count}`}
              className="h-full"
              style={{
                width: `${(s.count / result.total) * 100}%`,
                backgroundColor: s.color,
              }}
            />
          ))}
        </span>
      );
  }
}

export type FooterCellProps = {
  /** The kind to aggregate AS — the column's kind, or a mirror's target kind. */
  aggregateKind: ColumnKind;
  /** Per-item values already in `aggregateKind`'s shape (null = empty cell). */
  values: readonly unknown[];
  /** Options for distribution rendering (status/dropdown). */
  options?: readonly ColumnOption[];
  /** ISO 4217 code when aggregateKind is currency (formats numeric results). */
  currency?: string;
  /** AED dirham-sign display flag from the column settings (absent = ON). */
  dirhamSign?: boolean;
  /** The currently chosen aggregation, if any. */
  current?: AggregationId;
  /** Allowed aggregations for the picker (default-first). */
  allowed: AggregationId[];
  /** Whether the viewer may change the aggregation. */
  canEdit: boolean;
  /** Persist a new choice (`null` clears it). */
  onChange: (agg: AggregationId | null) => void;
  /** Value emphasis; see `FooterTone`. */
  tone?: FooterTone;
};

/**
 * One column's summary-footer cell: shows the chosen aggregate (or, when editable
 * and unset, an "Add summary" control that appears on hover) and — for editors — a dropdown to pick
 * an aggregation or clear it. Computing the value is pure + client-side (0
 * round-trips); only the choice persists (a column-settings server action).
 */
export function FooterCell({
  aggregateKind,
  values,
  options,
  currency,
  dirhamSign,
  current,
  allowed,
  canEdit,
  onChange,
  tone,
}: FooterCellProps) {
  const result: AggregateResult = current
    ? aggregate(aggregateKind, current, values, options, currency)
    : { kind: "empty" };

  const label = current ? AGGREGATION_LABEL[current] : null;

  const body = (
    <span className="flex min-w-0 items-center gap-1.5 truncate">
      {label && result.kind !== "empty" && (
        <Kicker size="xs" className="shrink-0">
          {label}
        </Kicker>
      )}
      <FooterValue result={result} dirhamSign={dirhamSign} tone={tone} />
      {!current && canEdit && (
        // Quiet until the row is pointed at or focused: a column nobody has
        // summarised should not add a word to every group. Touch has no hover,
        // so there it stays visible.
        <Plus
          aria-hidden
          className="text-muted-foreground size-3 opacity-0 transition-opacity group-hover/footer:opacity-100 group-focus-visible/footer:opacity-100 group-data-[state=open]/footer:opacity-100 pointer-coarse:opacity-60"
        />
      )}
    </span>
  );

  if (!canEdit) {
    return (
      <span className="flex w-full min-w-0 items-center justify-center px-2">
        {body}
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={current ? undefined : "Add summary"}
        title={current ? undefined : "Add summary"}
        className="group/footer hover:bg-state-hover/60 focus-visible:ring-ring flex h-full w-full min-w-0 items-center justify-center gap-1 px-2 text-center transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset pointer-coarse:min-h-11"
      >
        {body}
        {current && (
          <ChevronDown
            aria-hidden
            className="text-muted-foreground size-3 shrink-0 opacity-0 transition-opacity group-hover/footer:opacity-100 group-focus-visible/footer:opacity-100 pointer-coarse:opacity-60"
          />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 overflow-auto">
        {allowed.map((agg) => (
          <DropdownMenuItem
            key={agg}
            onSelect={() => onChange(agg)}
            className={current === agg ? "font-medium" : ""}
          >
            {AGGREGATION_LABEL[agg]}
          </DropdownMenuItem>
        ))}
        {current && (
          <DropdownMenuItem
            onSelect={() => onChange(null)}
            className="text-muted-foreground"
          >
            None
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
