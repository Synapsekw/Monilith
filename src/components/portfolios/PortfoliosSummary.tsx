import { KpiCard } from "@/components/folders/charts/KpiCard";
import { HealthMixBar } from "@/components/planning/HealthMixBar";
import { plural } from "@/lib/planning/pace";
import { totalsAcross, type PortfolioListEntry } from "@/lib/portfolios/view";
import { money } from "./words";

/** The four numbers above the cards, over every portfolio. */
export function PortfoliosSummary({
  portfolios,
  today,
}: {
  portfolios: PortfolioListEntry[];
  today: string;
}) {
  const t = totalsAcross(portfolios, today);
  const [firstLate, ...moreLate] = t.pastEnd;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <KpiCard
        label="Boards on track"
        value={String(t.mix.on_track + t.mix.done)}
        valueSuffix={`of ${t.boards}`}
        subFact={`Across ${plural(portfolios.length, "portfolio")}`}
        barColor="green"
        footer={<HealthMixBar mix={t.mix} />}
      />
      <KpiCard
        label="Overdue items"
        value={t.overdue.toLocaleString("en-US")}
        subFact={
          t.overdue > 0
            ? `Top-level items on ${plural(t.overdueBoards, "board")}`
            : "Nothing is late"
        }
        barColor={t.overdue > 0 ? "red" : "green"}
      />
      <KpiCard
        label="Past end date"
        value={String(t.pastEnd.length)}
        subFact={
          firstLate
            ? `${firstLate}${moreLate.length > 0 ? ` and ${moreLate.length} more` : ""}`
            : "Every board is inside its dates"
        }
        barColor={t.pastEnd.length > 0 ? "red" : "green"}
      />
      <KpiCard
        label="Budget"
        value={money(t.budget)}
        subFact={`Set on ${t.budgeted} of ${plural(t.placements, "board")}`}
      />
    </div>
  );
}
