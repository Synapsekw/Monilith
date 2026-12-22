import { KpiCard } from "@/components/folders/charts/KpiCard";
import { HealthMixBar } from "@/components/planning/HealthMixBar";
import { PaceBar } from "@/components/planning/PaceBar";
import { formatDay, paceText, plural } from "@/lib/planning/pace";
import { summarize } from "@/lib/portfolios/view";
import type { PortfolioRow } from "@/lib/portfolios/types";
import { money, percent } from "./words";

/** The four numbers on top of a portfolio. The overdue one opens its list. */
export function PortfolioSummary({
  rows,
  today,
  overdueOpen,
  overdueId,
  onToggleOverdue,
}: {
  rows: PortfolioRow[];
  today: string;
  overdueOpen: boolean;
  /** id of the region the overdue card opens. */
  overdueId: string;
  onToggleOverdue: () => void;
}) {
  const t = summarize(rows);
  const needHelp = t.mix.at_risk + t.mix.off_track;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <KpiCard
        label="Progress"
        value={t.progress === null ? "None" : percent(t.progress)}
        subFact={
          t.progress === null
            ? "No board says what counts as done"
            : `${t.doneItems} of ${plural(t.totalItems, "item")} done${
                t.unmapped > 0
                  ? `. ${plural(t.unmapped, "board")} not counted`
                  : ""
              }`
        }
        footer={
          <div>
            <PaceBar
              progress={t.progress}
              start={t.start}
              end={t.end}
              today={today}
            />
            <p className="text-muted-foreground text-xs">
              {paceText({
                progress: t.progress,
                start: t.start,
                end: t.end,
                today,
              })}
            </p>
          </div>
        }
      />
      <KpiCard
        label="Boards on track"
        value={String(t.mix.on_track + t.mix.done)}
        valueSuffix={`of ${t.boards}`}
        subFact={
          needHelp > 0
            ? `${needHelp} ${needHelp === 1 ? "needs" : "need"} attention`
            : "None needs attention"
        }
        barColor="green"
        footer={<HealthMixBar mix={t.mix} />}
      />
      <KpiCard
        label="Overdue items"
        value={t.overdue.toLocaleString("en-US")}
        subFact={
          t.overdue > 0
            ? `Top-level items on ${plural(
                rows.filter((r) => r.overdueItems > 0).length,
                "board",
              )}`
            : "Nothing is late"
        }
        barColor={t.overdue > 0 ? "red" : "green"}
        action={
          t.overdue > 0 || overdueOpen
            ? {
                label: `${overdueOpen ? "Hide" : "Show"} the ${plural(t.overdue, "overdue item")}`,
                expanded: overdueOpen,
                controls: overdueId,
                onToggle: onToggleOverdue,
              }
            : undefined
        }
      />
      <KpiCard
        label="Budget"
        value={money(t.budget)}
        subFact={`Set on ${t.budgeted} of ${plural(t.boards, "board")}${
          t.end ? `. Last end date ${formatDay(t.end, today)}` : ""
        }`}
      />
    </div>
  );
}
