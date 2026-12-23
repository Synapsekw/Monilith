import type { PortfolioPriority } from "@/lib/portfolios/types";
import { StatusPill, type StatusColor } from "@/components/ui/status-pill";
import { PRIORITY_LABEL } from "./words";

const PRIORITY_COLOR: Record<PortfolioPriority, StatusColor> = {
  critical: "red",
  high: "orange",
  medium: "blue",
  low: "gray",
};

export function PriorityPill({
  priority,
}: {
  priority: PortfolioPriority | null;
}) {
  if (!priority)
    return <span className="text-muted-foreground text-xs">None</span>;
  return (
    <StatusPill variant="soft" color={PRIORITY_COLOR[priority]}>
      {PRIORITY_LABEL[priority]}
    </StatusPill>
  );
}
