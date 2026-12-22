import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { GoalStatusPill } from "@/components/goals/GoalStatusPill";

it.each([
  ["on_track", "On track"],
  ["at_risk", "At risk"],
  ["off_track", "Off track"],
  ["done", "Done"],
] as const)("writes %s as %s", (status, label) => {
  render(<GoalStatusPill status={status} />);
  expect(screen.getByText(label)).toBeInTheDocument();
});
