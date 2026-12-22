import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { workPage, workRow } from "@/lib/my-work/fixtures";
import {
  DEFAULT_VIEW,
  parseWorkView,
  type WorkPage,
  type WorkView,
} from "@/lib/my-work/view";
import { AllMyWork } from "./AllMyWork";

const actions = vi.hoisted(() => ({
  loadMyWork: vi.fn(),
  markMyWorkDone: vi.fn(),
  setMyWorkStatus: vi.fn(),
  setMyWorkDueDate: vi.fn(),
  undoMyWorkChange: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/my-work/actions", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/test/url-search-params"))
    .useUrlSearchParams,
}));

const undo = { itemId: "a", columnId: "c", previous: null, written: null };
const rows = [
  workRow({
    itemId: "a",
    name: "Pay invoice",
    dueDate: "2026-12-20",
    groupKey: "overdue",
  }),
  workRow({
    itemId: "b",
    name: "Write copy",
    groupKey: "overdue",
    isSubItem: true,
    parentName: "New site",
  }),
  workRow({
    itemId: "c",
    name: "Read plan",
    boardId: "b2",
    boardName: "Finance",
    role: "supporting",
    groupKey: "supporting",
  }),
];

function show(initial: WorkPage | null, url = "/my-work") {
  window.history.replaceState(null, "", url);
  const params = new URL(window.location.href).searchParams;
  const initialView: WorkView = parseWorkView((k) => params.get(k));
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  });
  const ui = (page: WorkPage | null) => (
    <QueryClientProvider client={client}>
      <AllMyWork orgId="o1" initial={page} initialView={initialView} />
    </QueryClientProvider>
  );
  const view = render(ui(initial));
  return { update: (page: WorkPage | null) => view.rerender(ui(page)) };
}
const url = () => new URL(window.location.href).search;

beforeEach(() => {
  for (const fn of [...Object.values(actions), ...Object.values(toast)])
    fn.mockReset();
});

describe("AllMyWork", () => {
  it("shows the server's page with no request, and says what it counts", () => {
    show(workPage(rows, { openTotal: 612, subTotal: 40 }));
    expect(
      screen.getByText("612 open items, including 40 sub-items"),
    ).toBeInTheDocument();
    expect(screen.getByText(/sub-item of New site/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pay invoice" })).toHaveAttribute(
      "href",
      "/boards/b1?item=a",
    );
    expect(actions.loadMyWork).not.toHaveBeenCalled();
  });

  it("offers no controls on a board the person can only view", () => {
    show(workPage(rows));
    const row = screen.getByRole("link", { name: "Read plan" }).closest("li")!;
    expect(within(row).queryAllByRole("button")).toEqual([]);
  });

  it("asks the database once for a chip, keeps the choice in the URL and the old rows meanwhile", async () => {
    let answer: (v: unknown) => void = () => {};
    actions.loadMyWork.mockReturnValue(new Promise((r) => (answer = r)));
    show(workPage(rows));
    await userEvent.click(screen.getByRole("button", { name: /^Later/ }));
    expect(url()).toBe("?due=later");
    expect(actions.loadMyWork.mock.calls).toEqual([
      [{ view: { ...DEFAULT_VIEW, due: "later" }, offset: 0 }],
    ]);
    expect(screen.getByText("Pay invoice")).toBeInTheDocument();
    await act(async () =>
      answer({ ok: true, data: workPage([], { openTotal: 3 }) }),
    );
    expect(await screen.findByText("Nothing matches")).toBeInTheDocument();
    // Back to a view already read: no second request.
    await userEvent.click(
      screen.getByRole("button", { name: "Clear filters" }),
    );
    expect(url()).toBe("");
    expect(screen.getByText("Pay invoice")).toBeInTheDocument();
    expect(actions.loadMyWork).toHaveBeenCalledTimes(1);
  });

  it("searches once typing stops", async () => {
    actions.loadMyWork.mockResolvedValue({ ok: true, data: workPage(rows) });
    show(workPage(rows));
    await userEvent.type(screen.getByLabelText("Search my work"), "copy");
    await waitFor(() => expect(url()).toBe("?q=copy"));
    await waitFor(() => expect(actions.loadMyWork).toHaveBeenCalledTimes(1));
    expect(actions.loadMyWork.mock.calls[0][0].view.q).toBe("copy");
  });

  it("filters by status label and by having none", async () => {
    actions.loadMyWork.mockResolvedValue({ ok: true, data: workPage(rows) });
    show(workPage(rows));
    const status = screen.getByLabelText("Status");
    await userEvent.selectOptions(status, "No status");
    expect(url()).toBe("?status=%7Enone");
    expect(actions.loadMyWork.mock.calls[0][0].view.status).toBe("");
    await userEvent.selectOptions(status, "Working on it");
    expect(actions.loadMyWork.mock.calls[1][0].view.status).toBe(
      "Working on it",
    );
  });

  it("collapses a group without a request", async () => {
    show(workPage(rows));
    const head = screen.getByRole("button", { name: /Group overdue/ });
    await userEvent.click(head);
    expect(head).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Pay invoice")).not.toBeInTheDocument();
    expect(actions.loadMyWork).not.toHaveBeenCalled();
  });

  it("loads the next hundred and never lists an item twice", async () => {
    const many = Array.from({ length: 100 }, (_, i) =>
      workRow({ itemId: `r${i}`, groupKey: "none" }),
    );
    const total = { total: 101, openTotal: 101 };
    const groups = [{ key: "none", label: "No date", total: 101 }];
    actions.loadMyWork.mockResolvedValue({
      ok: true,
      data: workPage([many[99], workRow({ itemId: "r100" })], {
        ...total,
        groups,
      }),
    });
    show(workPage(many, { ...total, groups }));
    expect(screen.getByText("Showing 100 of 101")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
    expect(await screen.findByText("Showing 101 of 101")).toBeInTheDocument();
    expect(actions.loadMyWork.mock.calls[0][0].offset).toBe(100);
    expect(screen.getAllByRole("listitem")).toHaveLength(101);
  });

  it("marks done at once, takes the server's fresh page, and can undo", async () => {
    actions.markMyWorkDone.mockResolvedValue({ ok: true, data: { undo } });
    actions.undoMyWorkChange.mockResolvedValue({ ok: true, data: undefined });
    const { update } = show(workPage(rows));
    await userEvent.click(
      screen.getByRole("button", { name: "Mark done: Pay invoice" }),
    );
    expect(screen.queryByText("Pay invoice")).not.toBeInTheDocument();
    // The keyboard stays in the list.
    expect(
      screen.getByRole("button", { name: "Mark done: Write copy" }),
    ).toHaveFocus();

    update(workPage(rows.slice(1)));
    expect(screen.getByText("2 open items")).toBeInTheDocument();
    await act(async () => toast.success.mock.calls[0][1].action.onClick());
    expect(actions.undoMyWorkChange).toHaveBeenCalledWith(undo);
    update(workPage(rows));
    expect(screen.getByText("Pay invoice")).toBeInTheDocument();
    expect(actions.loadMyWork).not.toHaveBeenCalled();
  });

  it("puts the row back and says why when a write is refused", async () => {
    actions.markMyWorkDone.mockResolvedValue({
      ok: false,
      error: "No access.",
    });
    show(workPage(rows));
    await userEvent.click(
      screen.getByRole("button", { name: "Mark done: Pay invoice" }),
    );
    expect(await screen.findByText("Pay invoice")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith(
      '"Pay invoice" was not marked done. No access.',
    );
  });

  it("changes a status and clears a due date in place", async () => {
    actions.setMyWorkStatus.mockResolvedValue({ ok: true, data: { undo } });
    actions.setMyWorkDueDate.mockResolvedValue({ ok: true, data: { undo } });
    const { update } = show(workPage(rows));
    await userEvent.click(
      screen.getByRole("button", { name: /Change status of Pay invoice/ }),
    );
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Done" }),
    );
    expect(actions.setMyWorkStatus).toHaveBeenCalledWith({
      itemId: "a",
      optionId: "o2",
    });
    update(workPage([...rows]));
    await userEvent.click(
      screen.getByRole("button", { name: /Change due date for Pay invoice/ }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Clear date" }),
    );
    expect(actions.setMyWorkDueDate).toHaveBeenCalledWith({
      itemId: "a",
      dueDate: null,
    });
    expect(
      screen.getByRole("button", { name: "Set a due date for Pay invoice" }),
    ).toBeDisabled();
  });

  it("says a failed list failed, and tries again", async () => {
    actions.loadMyWork.mockResolvedValue({ ok: false, error: "boom" });
    show(null);
    expect(
      await screen.findByText("Your full list could not be loaded"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing/)).not.toBeInTheDocument();
    actions.loadMyWork.mockResolvedValue({ ok: true, data: workPage(rows) });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Pay invoice")).toBeInTheDocument();
  });

  it("keeps the filters when one of them fails, so there is a way back", async () => {
    actions.loadMyWork.mockResolvedValue({ ok: false, error: "boom" });
    show(workPage(rows));
    await userEvent.click(screen.getByRole("button", { name: /^Later/ }));
    await screen.findByText("Your full list could not be loaded");
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(screen.getByText("Pay invoice")).toBeInTheDocument();
  });

  it("says nothing is assigned, even with a filter in the URL", () => {
    show(workPage([]), "/my-work?due=today");
    expect(screen.getByText("Nothing assigned to you yet")).toBeInTheDocument();
    expect(screen.queryByLabelText("Search my work")).not.toBeInTheDocument();
  });
});
