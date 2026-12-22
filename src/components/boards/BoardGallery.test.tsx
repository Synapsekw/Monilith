import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BoardGallery } from "./BoardGallery";

const boards = [
  { id: "b1", name: "Launch plan" },
  { id: "b2", name: "Hiring", sharedBy: "Ana Kovač" },
];

describe("BoardGallery", () => {
  it("links every board and says who shared it, before any numbers arrive", () => {
    render(<BoardGallery boards={boards} />);
    expect(screen.getByRole("link", { name: "Launch plan" })).toHaveAttribute(
      "href",
      "/boards/b1",
    );
    expect(screen.getByText("Shared by Ana Kovač")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows progress, the overdue count and the people on the board", () => {
    render(
      <BoardGallery
        boards={boards}
        stats={{
          b1: {
            total: 8,
            done: 6,
            overdue: 2,
            people: [{ id: "u1", name: "Ana Kovač", avatarUrl: null }],
          },
        }}
      />,
    );
    const card = screen.getByTestId("board-card-b1");
    expect(
      within(card).getByRole("progressbar", { name: "Launch plan: 75% done" }),
    ).toHaveAttribute("aria-valuenow", "75");
    expect(within(card).getByText("6 of 8 done")).toBeInTheDocument();
    expect(within(card).getByText("2 overdue")).toBeInTheDocument();
    expect(
      within(card).getByLabelText("On this board: Ana Kovač"),
    ).toBeVisible();
  });

  it("does not claim 0% for a board with no items, or for one it has no numbers for", () => {
    render(
      <BoardGallery
        boards={boards}
        stats={{ b1: { total: 0, done: 0, overdue: 0, people: [] } }}
      />,
    );
    expect(screen.getByText("No items yet")).toBeInTheDocument();
    expect(screen.queryByText(/0%/)).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
