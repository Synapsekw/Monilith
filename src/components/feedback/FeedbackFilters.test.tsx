import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { FeedbackFilters } from "./FeedbackFilters";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("kind=bug&status=in_progress"),
}));

test("announces the active kind and status separately on touch", () => {
  render(<FeedbackFilters rows={[]} />);
  for (const name of ["Bug", "In progress"]) {
    expect(screen.getByRole("button", { name, pressed: true })).toHaveClass(
      "pointer-coarse:min-h-11",
    );
  }
  expect(
    screen.getByRole("button", { name: "Resolved", pressed: false }),
  ).toBeEnabled();
});
