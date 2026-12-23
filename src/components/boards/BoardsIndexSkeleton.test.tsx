import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BoardsIndexSkeleton } from "./BoardsIndexSkeleton";

describe("BoardsIndexSkeleton", () => {
  it("exposes the busy a11y contract", () => {
    render(<BoardsIndexSkeleton />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status.getAttribute("aria-label")).toMatch(/^Loading/);
  });

  it("mirrors BoardsIndex's centered column scaffold", () => {
    render(<BoardsIndexSkeleton />);
    const status = screen.getByRole("status");
    expect(status.className).toContain("mx-auto");
    expect(status.className).toContain("max-w-6xl");
    expect(status.className).toContain("flex-col");
  });

  it("renders a heading block, board cards, and the archived section", () => {
    render(<BoardsIndexSkeleton />);
    expect(screen.getByTestId("skeleton-header")).toBeInTheDocument();
    expect(screen.getAllByTestId("board-card-skeleton").length).toBe(6);
    expect(screen.getByTestId("archived-section-skeleton")).toBeInTheDocument();
  });
});
