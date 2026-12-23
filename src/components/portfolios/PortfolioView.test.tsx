import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { portfolioRow as row } from "@/lib/portfolios/fixtures";
import type { PortfolioRow } from "@/lib/portfolios/types";
import { PortfolioView } from "./PortfolioView";

const actions = vi.hoisted(() => ({
  addBoardsToPortfolio: vi.fn(),
  updatePortfolio: vi.fn(),
  deletePortfolio: vi.fn(),
  updatePortfolioPlacement: vi.fn(),
  removePortfolioBoard: vi.fn(),
  restorePortfolioBoard: vi.fn(),
  getPortfolioOverdueItems: vi.fn(),
  getStatusColumnsForBoard: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/portfolios/actions", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", async () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: (await import("@/test/url-search-params"))
    .useUrlSearchParams,
}));

const mia = { userId: "u1", fullName: "Mia Lind", avatarUrl: null };
const billing = row({
  id: "billing",
  name: "Billing",
  position: 3,
  autoHealth: "off_track",
  overdueItems: 60,
  budget: 500,
  statusNote: "Waiting on legal",
  priority: "high",
  ownerUserId: "u1",
  owner: mia,
  timelineStart: "2026-11-01",
  timelineEnd: "2026-12-10",
});
const docs = row({ id: "docs", name: "Docs", budget: 900 });
const hidden = row({
  id: "hidden",
  name: "(no access)",
  readable: false,
  totalItems: 0,
  doneItems: 0,
  autoHealth: null,
});

function show(
  rows: PortfolioRow[] = [docs, billing, hidden],
  { canEdit = true } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <PortfolioView
        portfolio={{ id: "p1", name: "Launch", description: "Q1" }}
        rows={rows}
        members={[mia]}
        addableBoards={[
          { id: "b8", name: "Alpha" },
          { id: "b9", name: "Beta" },
        ]}
        today="2026-12-22"
        canEdit={canEdit}
      />
    </QueryClientProvider>,
  );
}
const openBilling = () =>
  window.history.replaceState(null, "", "/portfolios/p1?board=billing");

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/portfolios/p1");
  actions.updatePortfolioPlacement.mockResolvedValue({ ok: true, data: null });
});

describe("PortfolioView", () => {
  it("lists boards worst first, with notes and budgets", () => {
    show();
    const boards = screen.getAllByTestId("overview-board");
    expect(boards[0]).toHaveTextContent("Billing");
    expect(boards[0]).toHaveTextContent("60 overdue");
    // A board without access is named as such, never as "(no access)".
    expect(boards[2]).toHaveTextContent("A board you cannot open");
    expect(screen.queryByText(/no access/)).toBeNull();
    expect(screen.getByText("Waiting on legal")).toBeInTheDocument();
  });

  it("switches tabs by keyboard and keeps the tab in the URL", async () => {
    show();
    screen.getByRole("tab", { name: /Overview/ }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(window.location.search).toBe("?view=boards");
    expect(screen.getByRole("table")).toBeInTheDocument();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Timeline" })).toHaveFocus();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("sorts the table and says how it is sorted", async () => {
    window.history.replaceState(null, "", "/portfolios/p1?view=boards");
    show();
    const names = () =>
      screen
        .getAllByTestId("board-row")
        .map((r) => within(r).getAllByRole("cell")[0]!.textContent);
    expect(names()).toEqual(["Billing", "Docs", "A board you cannot open"]);
    await userEvent.click(screen.getByRole("button", { name: "Budget" }));
    expect(names()[0]).toBe("Docs");
    expect(
      screen.getByRole("columnheader", { name: "Budget" }),
    ).toHaveAttribute("aria-sort", "descending");
    // Only boards the reader can open are links.
    expect(
      screen.queryByRole("link", { name: "A board you cannot open" }),
    ).toBeNull();
  });

  it("invites an editor to add boards, and a reader to wait", () => {
    const { unmount } = show([]);
    expect(screen.getByText("Add the first board")).toBeInTheDocument();
    unmount();
    show([], { canEdit: false });
    expect(screen.getByText("No boards yet")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("overdue list", () => {
  const page = (from: number, n: number, total = 60) => ({
    ok: true,
    data: {
      total,
      rows: Array.from({ length: n }, (_, i) => ({
        itemId: `i${from + i}`,
        itemName: `Item ${from + i}`,
        boardId: "b1",
        boardName: "Billing",
        dueOn: "2026-12-20",
      })),
    },
  });
  const openList = () =>
    userEvent.click(
      screen.getByRole("button", { name: "Show the 60 overdue items" }),
    );

  it("reads nothing until it is opened, then one page at a time", async () => {
    actions.getPortfolioOverdueItems
      .mockResolvedValueOnce(page(0, 50))
      .mockResolvedValueOnce(page(50, 10));
    show();
    expect(actions.getPortfolioOverdueItems).not.toHaveBeenCalled();
    await openList();
    expect(await screen.findByText("Showing 50 of 60.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Item 0" })).toHaveAttribute(
      "href",
      "/boards/b1?item=i0",
    );
    expect(screen.getAllByText("2 days late")).toHaveLength(50);
    await userEvent.click(screen.getByRole("button", { name: "Show 10 more" }));
    expect(await screen.findByText("Showing 60 of 60.")).toBeInTheDocument();
    expect(actions.getPortfolioOverdueItems).toHaveBeenLastCalledWith({
      portfolioId: "p1",
      limit: 50,
      offset: 50,
    });
  });

  it("says when the card and the list disagree", async () => {
    actions.getPortfolioOverdueItems.mockResolvedValue(page(0, 2, 2));
    show();
    await openList();
    expect(await screen.findByText(/The card says 60/)).toBeInTheDocument();
  });

  it("offers Retry after a failure", async () => {
    actions.getPortfolioOverdueItems
      .mockResolvedValueOnce({ ok: false, error: "Try again in a moment." })
      .mockResolvedValueOnce(page(0, 50));
    show();
    await openList();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Try again in a moment.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Showing 50 of 60.")).toBeInTheDocument();
  });
});

describe("board panel", () => {
  it("opens from a board and closes back to the page", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Docs" }));
    expect(window.location.search).toBe("?board=docs");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(window.location.search).toBe("");
  });

  it("saves a field only when it changed", async () => {
    openBilling();
    show();
    const note = screen.getByLabelText("Status note");
    await userEvent.click(note);
    await userEvent.tab();
    expect(actions.updatePortfolioPlacement).not.toHaveBeenCalled();
    await userEvent.type(note, "!");
    await userEvent.tab();
    expect(actions.updatePortfolioPlacement).toHaveBeenCalledWith({
      placementId: "billing",
      portfolioId: "p1",
      statusNote: "Waiting on legal!",
    });
    await userEvent.selectOptions(screen.getByLabelText("Health"), "at_risk");
    expect(actions.updatePortfolioPlacement).toHaveBeenLastCalledWith({
      placementId: "billing",
      portfolioId: "p1",
      healthOverride: "at_risk",
    });
  });

  it("does not lose the last edit when the panel is closed from a field", async () => {
    openBilling();
    show();
    await userEvent.type(screen.getByLabelText("Status note"), "?");
    await userEvent.keyboard("{Escape}");
    expect(actions.updatePortfolioPlacement).toHaveBeenCalledWith(
      expect.objectContaining({ statusNote: "Waiting on legal?" }),
    );
  });

  it("puts a refused choice back and says why", async () => {
    actions.updatePortfolioPlacement.mockResolvedValue({
      ok: false,
      error: "Not yours.",
    });
    openBilling();
    show();
    const priority = screen.getByLabelText("Priority");
    await userEvent.selectOptions(priority, "low");
    expect(await screen.findByText("Not yours.")).toBeInTheDocument();
    expect(priority).toHaveValue("high");
    expect(priority).toHaveAttribute("aria-invalid", "true");
  });

  it("rejects a negative budget without a request", async () => {
    openBilling();
    show();
    const budget = screen.getByLabelText("Budget");
    await userEvent.clear(budget);
    await userEvent.type(budget, "-5");
    await userEvent.tab();
    expect(screen.getByText("Enter 0 or more.")).toBeInTheDocument();
    expect(actions.updatePortfolioPlacement).not.toHaveBeenCalled();
  });

  it("reads the board's statuses on demand and saves what counts as done", async () => {
    actions.getStatusColumnsForBoard.mockResolvedValue({
      ok: true,
      data: {
        columns: [
          {
            id: "col1",
            name: "Status",
            options: [
              { id: "done", label: "Done", color: "#0a0" },
              { id: "live", label: "Live", color: "#00a" },
            ],
          },
        ],
      },
    });
    openBilling();
    show();
    expect(actions.getStatusColumnsForBoard).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "What counts as done" }),
    );
    await userEvent.click(await screen.findByLabelText("Live"));
    expect(actions.updatePortfolioPlacement).toHaveBeenCalledWith({
      placementId: "billing",
      portfolioId: "p1",
      doneColumnId: "col1",
      doneOptionIds: ["done", "live"],
    });
  });

  it("saves the last edit when Back closes the panel", async () => {
    openBilling();
    show();
    const note = screen.getByLabelText("Status note");
    await userEvent.clear(note);
    await userEvent.type(note, "Signed");
    act(() => window.history.replaceState(null, "", "/portfolios/p1"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.updatePortfolioPlacement).toHaveBeenCalledTimes(1);
    expect(actions.updatePortfolioPlacement).toHaveBeenCalledWith({
      placementId: "billing",
      portfolioId: "p1",
      statusNote: "Signed",
    });
  });

  it("says so when the connection fails", async () => {
    actions.updatePortfolioPlacement.mockRejectedValue(new TypeError("fetch"));
    openBilling();
    show();
    await userEvent.selectOptions(screen.getByLabelText("Priority"), "low");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The connection failed",
    );
    expect(screen.getByLabelText("Priority")).toHaveValue("high");
  });

  it("gives the focus back to the row that opened it", async () => {
    show();
    const row = screen.getByRole("button", { name: /Billing/ });
    row.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(row).toHaveFocus());
  });

  it("gives the focus back to the menu after its dialog", async () => {
    show();
    const menu = screen.getByRole("button", { name: "Options for Launch" });
    await userEvent.click(menu);
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Delete portfolio/ }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => expect(menu).toHaveFocus());
  });

  it("removes with an Undo that restores every field", async () => {
    // The row as it was deleted, with a note saved just before.
    actions.removePortfolioBoard.mockResolvedValue({
      ok: true,
      data: {
        placement: {
          id: "billing",
          board_id: "board-billing",
          position: 3,
          owner_user_id: "u1",
          priority: "high",
          budget: 500,
          health_override: null,
          status_note: "Signed",
          done_column_id: "col1",
          done_option_ids: ["done"],
        },
      },
    });
    actions.restorePortfolioBoard.mockResolvedValue({ ok: true, data: null });
    openBilling();
    show();
    await userEvent.click(
      screen.getByRole("button", { name: "Remove from portfolio" }),
    );
    await waitFor(() => expect(window.location.search).toBe(""));
    const [message, options] = toast.success.mock.calls[0]!;
    expect(message).toBe("Removed Billing from the portfolio");
    options.action.onClick();
    expect(actions.restorePortfolioBoard).toHaveBeenCalledWith({
      portfolioId: "p1",
      boardId: "board-billing",
      position: 3,
      ownerUserId: "u1",
      priority: "high",
      budget: 500,
      healthOverride: null,
      statusNote: "Signed",
      doneColumnId: "col1",
      doneOptionIds: ["done"],
    });
  });

  it("shows a reader the facts and no controls", () => {
    openBilling();
    show(undefined, { canEdit: false });
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByText("Mia Lind")).toBeInTheDocument();
    expect(
      within(panel).getByRole("link", { name: "Open board" }),
    ).toBeVisible();
    expect(panel.querySelector("input, select, textarea")).toBeNull();
    expect(within(panel).queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("explains a board the person cannot open", () => {
    window.history.replaceState(null, "", "/portfolios/p1?board=hidden");
    show();
    const panel = screen.getByRole("dialog");
    expect(panel).toHaveTextContent("You do not have access to this board");
    expect(within(panel).queryByRole("link")).toBeNull();
    expect(
      within(panel).queryByRole("button", { name: "What counts as done" }),
    ).toBeNull();
  });
});

describe("adding boards", () => {
  it("keeps only what was not added, and names it", async () => {
    actions.addBoardsToPortfolio.mockResolvedValue({
      ok: true,
      data: { added: 1, failed: [{ boardId: "b9", error: "Not found." }] },
    });
    show();
    await userEvent.click(screen.getByRole("button", { name: "Add boards" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add board" }),
    );
    expect(dialog).toHaveTextContent("Choose at least one board.");
    await userEvent.click(within(dialog).getByLabelText("Alpha"));
    await userEvent.click(within(dialog).getByLabelText("Beta"));
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add 2 boards" }),
    );
    expect(actions.addBoardsToPortfolio).toHaveBeenCalledWith({
      portfolioId: "p1",
      boardIds: ["b8", "b9"],
    });
    expect(
      await within(dialog).findByText(
        "Added 1 board. Not added: Beta. Not found.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Beta")).toBeChecked();
    expect(within(dialog).getByLabelText("Alpha")).not.toBeChecked();
  });
});
