import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { GoalsSkeleton } from "./GoalsSkeleton";

describe("GoalsSkeleton", () => {
  it("exposes the busy a11y contract and fills the page height", () => {
    render(<GoalsSkeleton />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status.getAttribute("aria-label")).toMatch(/^Loading/);
    expect(status.className).toContain("h-full");
    expect(status.className).toContain("flex-col");
  });

  it("holds the place of the header and the goal cards", () => {
    render(<GoalsSkeleton />);
    expect(screen.getByTestId("skeleton-header")).toBeInTheDocument();
    expect(screen.getAllByTestId("goal-row-skeleton")).toHaveLength(5);
  });
});
