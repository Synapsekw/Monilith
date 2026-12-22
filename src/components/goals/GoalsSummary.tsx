import { KpiCard } from "@/components/folders/charts/KpiCard";
import { HealthMixBar } from "@/components/planning/HealthMixBar";
import { isDueSoon, statusDisagrees, type GoalQuick } from "@/lib/goals/view";
import type { GoalNode } from "@/lib/goals/types";

/** The four numbers above the list. The last three filter it. */
export function GoalsSummary({
  goals,
  today,
  quick,
  onQuick,
}: {
  /** Every goal and sub-goal, unfiltered. */
  goals: GoalNode[];
  today: string;
  quick: GoalQuick | null;
  onQuick: (quick: GoalQuick | null) => void;
}) {
  const mix = { done: 0, on_track: 0, at_risk: 0, off_track: 0 };
  for (const g of goals) mix[g.status] += 1;
  const soon = goals
    .filter((g) => isDueSoon(g, today))
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  const review = goals.filter(statusDisagrees).length;
  const filter = (key: GoalQuick, label: string) => ({
    label,
    pressed: quick === key,
    onToggle: () => onQuick(quick === key ? null : key),
  });

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <KpiCard
        label="On track or done"
        value={String(mix.on_track + mix.done)}
        valueSuffix={`of ${goals.length}`}
        subFact="Goals and sub-goals"
        barColor="green"
        footer={<HealthMixBar mix={mix} />}
      />
      <KpiCard
        label="Needs attention"
        value={String(mix.at_risk + mix.off_track)}
        badge={
          mix.off_track > 0
            ? { text: `${mix.off_track} off track`, color: "red" }
            : undefined
        }
        subFact={`${mix.at_risk} at risk`}
        barColor="yellow"
        action={filter("attention", "Show only goals that need attention")}
      />
      <KpiCard
        label="Due in 30 days"
        value={String(soon.length)}
        subFact={soon[0] ? `Next: ${soon[0].name}` : "Nothing due soon"}
        action={filter("due", "Show only goals due in 30 days")}
      />
      <KpiCard
        label="Status to review"
        value={String(review)}
        subFact="Status set by hand differs from pace"
        barColor="yellow"
        action={filter("review", "Show only goals whose status needs a review")}
      />
    </div>
  );
}
