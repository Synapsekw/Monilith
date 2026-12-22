import { PLAN_HEALTH } from "@/components/planning/health";
import { StatusPill } from "@/components/ui/status-pill";
import {
  automaticHealth,
  boardHealth,
  healthDiffers,
} from "@/lib/portfolios/view";
import type { PortfolioRow } from "@/lib/portfolios/types";

/** A board's health; with `explain`, a line when it was set by hand and pace
 *  says something else. */
export function HealthPill({
  row,
  explain = false,
}: {
  row: PortfolioRow;
  explain?: boolean;
}) {
  const health = boardHealth(row);
  if (health === null)
    return (
      <span className="text-muted-foreground text-xs whitespace-nowrap">
        {row.readable ? "No data yet" : "Hidden"}
      </span>
    );
  const auto = automaticHealth(row);
  return (
    <>
      <StatusPill color={PLAN_HEALTH[health].color} variant="soft">
        {PLAN_HEALTH[health].label}
      </StatusPill>
      {explain && healthDiffers(row) && auto ? (
        <span className="text-muted-foreground text-2xs block whitespace-nowrap">
          Set by hand. Pace says {PLAN_HEALTH[auto].label.toLowerCase()}
        </span>
      ) : null}
    </>
  );
}
