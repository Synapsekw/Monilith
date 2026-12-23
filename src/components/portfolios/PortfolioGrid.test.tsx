import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { PortfolioGrid } from "./PortfolioGrid";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/portfolios/actions", () => ({
  updatePortfolioPlacement: vi.fn(),
  removePortfolioBoard: vi.fn(),
  addBoardToPortfolio: vi.fn(),
  getStatusColumnsForBoard: vi.fn(),
}));

test("the portfolio toolbar and board link stay tappable independently of the placement menu", async () => {
  const user = userEvent.setup();
  render(
    <PortfolioGrid
      portfolioId="p1"
      members={[]}
      addableBoards={[]}
      rows={[
        {
          id: "r1",
          boardId: "b1",
          name: "Launch",
          position: 0,
          ownerUserId: null,
          priority: null,
          budget: null,
          healthOverride: null,
          statusNote: null,
          doneColumnId: null,
          doneOptionIds: [],
          totalItems: 0,
          doneItems: 0,
          progressPct: null,
          timelineStart: null,
          timelineEnd: null,
          overdueItems: 0,
          autoHealth: null,
          health: null,
          owner: null,
        },
      ]}
    />,
  );
  expect(screen.getByRole("button", { name: "Priority" })).toHaveClass(
    "pointer-coarse:min-h-11",
  );
  expect(screen.getByRole("link", { name: "Launch" })).toHaveClass(
    "pointer-coarse:min-h-11",
  );
  await user.click(
    screen.getByRole("button", { name: "Edit Launch placement" }),
  );
  expect(screen.getByRole("combobox", { name: "Priority" })).toBeEnabled();
});
