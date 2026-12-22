import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoalDetailDrawer } from "@/components/goals/GoalDetailDrawer";
import { goalNode } from "@/lib/goals/fixtures";
import type { GoalNode, RowOwner } from "@/lib/goals/types";
import type { GoalLink } from "@/lib/goals/queries";

// The patched row updateGoal returns on success (only fields the drawer reads
// back via onGoalPatched matter here).
const PATCHED_ROW = { id: "g1", name: "Ship v2" };
const setGoalLinks = vi.fn().mockResolvedValue({ ok: true, data: null });
const getStatusColumnsForBoard = vi.fn();
const deleteGoal = vi.fn();
const toastError = vi.fn();
const updateGoal = vi
  .fn()
  .mockResolvedValue({ ok: true, data: { goal: PATCHED_ROW } });

vi.mock("@/lib/goals/actions", () => ({
  setGoalLinks: (...a: unknown[]) => setGoalLinks(...a),
  getStatusColumnsForBoard: (...a: unknown[]) => getStatusColumnsForBoard(...a),
  updateGoal: (...a: unknown[]) => updateGoal(...a),
  deleteGoal: (...a: unknown[]) => deleteGoal(...a),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) },
}));

// The drawer no longer navigates on save — assert it never refreshes the route.
const refresh = vi.fn();
vi.mock("next/navigation", async () => ({
  useRouter: () => ({ refresh }),
  useSearchParams: (await import("@/test/url-search-params"))
    .useUrlSearchParams,
}));

// NewGoalDialog pulls in extra deps; stub it for this drawer test.
vi.mock("@/components/goals/NewGoalDialog", () => ({
  NewGoalDialog: () => null,
}));

const BOARD_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const COL_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const OPT_WORKING = "dddddddd-0000-0000-0000-000000000001";
const OPT_DONE = "dddddddd-0000-0000-0000-000000000002";

const goal: GoalNode = goalNode({
  name: "Ship v1",
  progressMode: "auto_boards",
  percent: null,
  autoHealth: "on_track",
});

const members: RowOwner[] = [
  { userId: "u1", fullName: "Dani", email: "d@x.io", avatarUrl: null },
];
const boards = [{ id: BOARD_ID, name: "Engineering" }];
const links: Record<string, GoalLink[]> = {
  g1: [{ boardId: BOARD_ID, doneColumnId: COL_ID, doneOptionIds: [OPT_DONE] }],
};

beforeEach(() => {
  window.history.replaceState(null, "", "/goals?goal=g1");
  setGoalLinks.mockClear();
  refresh.mockClear();
  updateGoal
    .mockClear()
    .mockResolvedValue({ ok: true, data: { goal: PATCHED_ROW } });
  getStatusColumnsForBoard.mockClear();
  getStatusColumnsForBoard.mockResolvedValue({
    ok: true,
    data: {
      columns: [
        {
          id: COL_ID,
          name: "Status",
          options: [
            { id: OPT_WORKING, label: "Working", color: "#3b82f6" },
            { id: OPT_DONE, label: "Done", color: "#22c55e" },
          ],
        },
      ],
    },
  });
});
afterEach(() => vi.clearAllMocks());

function renderDrawer(
  onGoalPatched?: (g: unknown) => void,
  shown: GoalNode = goal,
) {
  return render(
    <GoalDetailDrawer
      tree={[shown]}
      members={members}
      boards={boards}
      links={links}
      today="2026-12-22"
      currentUserId="u1"
      activeOrgId="o1"
      orgNames={{ o1: "Acme", o2: "Globex" }}
      onGoalPatched={onGoalPatched}
    />,
  );
}

describe("GoalDetailDrawer done-mapping", () => {
  it("lists the linked board and expands to show the persisted mapping", async () => {
    renderDrawer();
    expect(screen.getByText("Engineering")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", {
        name: /edit done mapping for engineering/i,
      }),
    );
    await waitFor(() =>
      expect(getStatusColumnsForBoard).toHaveBeenCalledWith(BOARD_ID),
    );
    expect(
      await screen.findByRole("checkbox", { name: /done/i }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /working/i }),
    ).not.toBeChecked();
  });

  it("toggling an option persists the full links array via setGoalLinks", async () => {
    renderDrawer();
    await userEvent.click(
      screen.getByRole("button", {
        name: /edit done mapping for engineering/i,
      }),
    );
    await userEvent.click(
      await screen.findByRole("checkbox", { name: /working/i }),
    );
    await waitFor(() => expect(setGoalLinks).toHaveBeenCalled());
    expect(setGoalLinks).toHaveBeenCalledWith({
      goalId: "g1",
      links: [
        {
          boardId: BOARD_ID,
          doneColumnId: COL_ID,
          doneOptionIds: [OPT_DONE, OPT_WORKING],
        },
      ],
    });
  });

  it("reverts the edited field and shows an error when updateGoal fails", async () => {
    updateGoal.mockResolvedValueOnce({ ok: false, error: "Save failed" });
    renderDrawer();
    const nameInput = screen.getByDisplayValue("Ship v1");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Ship v2");
    // Blur to fire the onBlur → patch().
    await userEvent.tab();
    await waitFor(() => expect(updateGoal).toHaveBeenCalled());
    // Name reverts to the server truth and the failure is surfaced.
    expect(await screen.findByRole("alert")).toHaveTextContent("Save failed");
    expect(screen.getByDisplayValue("Ship v1")).toBeInTheDocument();
  });

  it("reconciles a field blur via onGoalPatched and never refreshes the route", async () => {
    const onGoalPatched = vi.fn();
    renderDrawer(onGoalPatched);
    const nameInput = screen.getByDisplayValue("Ship v1");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Ship v2");
    await userEvent.tab(); // blur → patch()
    await waitFor(() => expect(updateGoal).toHaveBeenCalled());
    // The returned row is handed to the client owner for local reconciliation…
    await waitFor(() =>
      expect(onGoalPatched).toHaveBeenCalledWith(PATCHED_ROW),
    );
    // …and no second full-page refetch is triggered.
    expect(refresh).not.toHaveBeenCalled();
  });

  it("relies on setGoalLinks' own revalidate — no client refresh on link edits", async () => {
    renderDrawer();
    await userEvent.click(
      screen.getByRole("button", {
        name: /edit done mapping for engineering/i,
      }),
    );
    await userEvent.click(
      await screen.findByRole("checkbox", { name: /working/i }),
    );
    await waitFor(() => expect(setGoalLinks).toHaveBeenCalled());
    expect(refresh).not.toHaveBeenCalled();
  });

  it("does not refetch columns when re-expanding the same board", async () => {
    renderDrawer();
    const toggle = screen.getByRole("button", {
      name: /edit done mapping for engineering/i,
    });
    await userEvent.click(toggle); // expand
    await waitFor(() =>
      expect(getStatusColumnsForBoard).toHaveBeenCalledTimes(1),
    );
    await userEvent.click(toggle); // collapse
    await userEvent.click(toggle); // expand again
    expect(getStatusColumnsForBoard).toHaveBeenCalledTimes(1);
  });
});

describe("GoalDetailDrawer fields", () => {
  const dated = goalNode({
    startDate: "2026-12-01",
    dueDate: "2027-01-10",
    description: "Old text",
    progress: 0.2,
    autoHealth: "at_risk",
  });
  const user = userEvent.setup();

  it("opens on the panel itself, not inside a field", () => {
    renderDrawer(undefined, dated);
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("sends nothing when a field is left unchanged", async () => {
    renderDrawer(undefined, dated);
    for (const label of ["Name", "Start date", "Percent complete"])
      await user.click(screen.getByLabelText(label));
    await user.tab();
    expect(updateGoal).not.toHaveBeenCalled();
  });

  it("sends both dates, and keeps reversed ones here with an error", async () => {
    renderDrawer(undefined, dated);
    const due = screen.getByLabelText("Due date");
    await user.clear(due);
    await user.type(due, "2026-11-01");
    await user.tab();
    expect(due).toHaveAccessibleDescription(/before the start date/);
    expect(updateGoal).not.toHaveBeenCalled();
    await user.clear(due);
    await user.type(due, "2027-02-01");
    await user.tab();
    expect(updateGoal).toHaveBeenCalledWith({
      goalId: "g1",
      startDate: "2026-12-01",
      dueDate: "2027-02-01",
    });
  });

  it("saves the description, and null when emptied", async () => {
    renderDrawer(undefined, dated);
    await user.clear(screen.getByLabelText("What does success look like?"));
    await user.tab();
    expect(updateGoal).toHaveBeenCalledWith({
      goalId: "g1",
      description: null,
    });
  });

  it("saves the field being edited when the panel closes", async () => {
    renderDrawer(undefined, dated);
    updateGoal.mockResolvedValueOnce({ ok: false, error: "Offline" });
    await user.type(screen.getByLabelText("Name"), " two");
    await user.keyboard("{Escape}");
    expect(updateGoal).toHaveBeenCalledWith({ goalId: "g1", name: "Goal two" });
    // The field is gone, so the failure is announced elsewhere.
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        expect.stringContaining("Offline"),
      ),
    );
  });

  it("follows pace in one click and can undo it", async () => {
    const { rerender } = renderDrawer(undefined, dated);
    await user.click(screen.getByRole("button", { name: "Change to at risk" }));
    expect(updateGoal).toHaveBeenCalledWith({
      goalId: "g1",
      status: "at_risk",
    });
    rerender(
      <GoalDetailDrawer
        tree={[{ ...dated, status: "at_risk" }]}
        members={members}
        boards={boards}
        links={links}
        today="2026-12-22"
        currentUserId="u1"
        activeOrgId="o1"
        orgNames={{}}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(updateGoal).toHaveBeenLastCalledWith({
      goalId: "g1",
      status: "on_track",
    });
  });

  it("does not offer owners or sub-goals across organisations", () => {
    renderDrawer(undefined, { ...dated, orgId: "o2", owner: members[0]! });
    expect(screen.getByLabelText("Owner")).toBeDisabled();
    expect(screen.getByLabelText("Owner")).toHaveDisplayValue(/\S/);
    expect(screen.getByText(/belongs to Globex/)).toBeInTheDocument();
  });
});

describe("GoalDetailDrawer delete", () => {
  const parent = goalNode({
    name: "Launch",
    children: [
      goalNode({
        id: "g2",
        name: "Portal",
        children: [goalNode({ id: "g3", name: "Billing" })],
      }),
    ],
  });

  it("names every level it deletes, and Cancel sends nothing", async () => {
    renderDrawer(undefined, parent);
    await userEvent.click(screen.getByRole("button", { name: "Delete goal" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "along with its 2 sub-goals",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(deleteGoal).not.toHaveBeenCalled();
  });

  it("stays open with the reason when refused, and closes when done", async () => {
    deleteGoal
      .mockResolvedValueOnce({ ok: false, error: "Not yours" })
      .mockResolvedValueOnce({ ok: true, data: null });
    renderDrawer(undefined, parent);
    await userEvent.click(screen.getByRole("button", { name: "Delete goal" }));
    const confirm = screen.getByRole("button", { name: "Delete 3 goals" });
    await userEvent.click(confirm);
    expect(await screen.findByRole("alert")).toHaveTextContent("Not yours");
    await userEvent.click(confirm);
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(deleteGoal).toHaveBeenCalledWith({ goalId: "g1" });
  });
});
