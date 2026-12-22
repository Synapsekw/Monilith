import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mine: vi.fn(),
  shared: vi.fn(),
  archived: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: h.redirect,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/boards/queries", () => ({
  listMyBoards: h.mine,
  listSharedBoards: h.shared,
}));
vi.mock("@/lib/boards/trash-queries", () => ({
  getArchivedBoards: h.archived,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/boards/board-cards", () => ({
  getBoardCardStats: vi.fn(async () => ({})),
}));
vi.mock("@/lib/boards/actions", () => ({
  purgeBoard: vi.fn(),
  restoreBoard: vi.fn(),
}));

import BoardsIndex from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  h.mine.mockResolvedValue([]);
  h.shared.mockResolvedValue([]);
  h.archived.mockResolvedValue([]);
});

describe("/boards", () => {
  it("lists the boards instead of jumping into the first one", async () => {
    h.mine.mockResolvedValue([{ id: "b1", name: "Launch plan" }]);
    h.shared.mockResolvedValue([
      { id: "b2", name: "Hiring", owner_name: "Ana" },
    ]);
    render(await BoardsIndex());
    expect(h.redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Boards" })).toBeInTheDocument();
    expect(screen.getAllByText("Launch plan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Shared by Ana").length).toBeGreaterThan(0);
  });

  it("invites a first board when there is none", async () => {
    render(await BoardsIndex());
    expect(
      screen.getByText("Your boards will appear here"),
    ).toBeInTheDocument();
  });
});
