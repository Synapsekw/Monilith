import type { StatusPillColor } from "@/components/ui/status-pill";

/** The four states Goals and Portfolios report, with one label and colour each. */
export type PlanHealth = "on_track" | "at_risk" | "off_track" | "done";

export const PLAN_HEALTH: Record<
  PlanHealth,
  { label: string; color: StatusPillColor; bg: string }
> = {
  done: { label: "Done", color: "primary", bg: "bg-primary" },
  on_track: { label: "On track", color: "green", bg: "bg-status-green" },
  at_risk: { label: "At risk", color: "yellow", bg: "bg-status-yellow" },
  off_track: { label: "Off track", color: "red", bg: "bg-status-red" },
};

/** Best to worst: the order of bars and legends. */
export const PLAN_HEALTH_ORDER: readonly PlanHealth[] = [
  "done",
  "on_track",
  "at_risk",
  "off_track",
] as const;
