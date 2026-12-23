import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const h = vi.hoisted(() => ({
  createGoal: vi.fn(),
  setGoalLinks: vi.fn(),
  getStatusColumnsForBoard: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/goals/actions", () => ({
  createGoal: h.createGoal,
  setGoalLinks: h.setGoalLinks,
  getStatusColumnsForBoard: h.getStatusColumnsForBoard,
}));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));

import { NewGoalDialog } from "@/components/goals/NewGoalDialog";

beforeEach(() => {
  vi.clearAllMocks();
  h.createGoal.mockResolvedValue({ ok: true, data: { goal: { id: "new" } } });
  h.setGoalLinks.mockResolvedValue({ ok: true, data: null });
  h.getStatusColumnsForBoard.mockResolvedValue({
    ok: true,
    data: {
      columns: [
        { id: "c", name: "Status", options: [{ id: "d", label: "Done" }] },
      ],
    },
  });
});

async function open(props: Partial<Parameters<typeof NewGoalDialog>[0]> = {}) {
  render(
    <NewGoalDialog
      members={[]}
      boards={[{ id: "b1", name: "Portal build" }]}
      currentUserId="u1"
      today="2026-12-22"
      {...props}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: /new goal|add sub-goal/i }),
  );
}
const submit = () =>
  userEvent.click(screen.getByRole("button", { name: "Create goal" }));

describe("NewGoalDialog", () => {
  it("ties a server error to the name field and announces it", async () => {
    h.createGoal.mockResolvedValueOnce({ ok: false, error: "No such luck." });
    await open();
    const name = screen.getByLabelText("Goal name");
    expect(name).not.toHaveAttribute("aria-invalid");
    await userEvent.type(name, "Grow ARR");
    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("No such luck.");
    expect(name).toHaveAccessibleDescription("No such luck.");
    expect(name).toHaveAttribute("aria-invalid", "true");
  });

  it("asks for a name, a real target and dates in order before sending", async () => {
    await open();
    await submit();
    expect(screen.getByLabelText("Goal name")).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("Give the goal a name");

    await userEvent.type(screen.getByLabelText("Goal name"), "Cut costs");
    await userEvent.click(screen.getByRole("radio", { name: /A number/ }));
    await userEvent.clear(screen.getByLabelText("Starting at"));
    await userEvent.type(screen.getByLabelText("Starting at"), "9");
    await userEvent.type(screen.getByLabelText("Target"), "9");
    await submit();
    expect(screen.getByLabelText("Target")).toHaveAccessibleDescription(
      /differs from the starting number/,
    );

    await userEvent.clear(screen.getByLabelText("Target"));
    await userEvent.type(screen.getByLabelText("Target"), "4");
    await userEvent.type(screen.getByLabelText("Due date"), "2026-12-01");
    await submit();
    expect(screen.getByLabelText("Due date")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(h.createGoal).not.toHaveBeenCalled();
  });

  it("starts a number goal at its starting number", async () => {
    const onCreated = vi.fn();
    await open({ onCreated });
    await userEvent.type(screen.getByLabelText("Goal name"), "Cut costs");
    await userEvent.click(screen.getByRole("radio", { name: /A number/ }));
    await userEvent.clear(screen.getByLabelText("Starting at"));
    await userEvent.type(screen.getByLabelText("Starting at"), "9");
    await userEvent.type(screen.getByLabelText("Target"), "4");
    await submit();
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(h.createGoal).toHaveBeenCalledWith(
      expect.objectContaining({
        startValue: 9,
        currentValue: 9,
        targetValue: 4,
        percent: null,
        ownerId: "u1",
        startDate: "2026-12-22",
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("links the chosen board to the new goal", async () => {
    await open();
    await userEvent.type(screen.getByLabelText("Goal name"), "Ship");
    await userEvent.click(screen.getByRole("radio", { name: /Linked boards/ }));
    await userEvent.selectOptions(screen.getByLabelText("Board"), "b1");
    await submit();
    await waitFor(() => expect(h.success).toHaveBeenCalled());
    expect(h.setGoalLinks).toHaveBeenCalledWith({
      goalId: "new",
      links: [{ boardId: "b1", doneColumnId: "c", doneOptionIds: ["d"] }],
    });
  });

  it("says the goal exists when only the link failed", async () => {
    h.setGoalLinks.mockResolvedValueOnce({ ok: false, error: "nope" });
    await open();
    await userEvent.type(screen.getByLabelText("Goal name"), "Ship");
    await userEvent.click(screen.getByRole("radio", { name: /Linked boards/ }));
    await userEvent.selectOptions(screen.getByLabelText("Board"), "b1");
    await submit();
    await waitFor(() =>
      expect(h.error).toHaveBeenCalledWith(
        expect.stringMatching(/^Created "Ship", but/),
      ),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("adds a sub-goal under its parent, without the sub-goals measure", async () => {
    await open({ parent: { id: "p1", name: "Launch" } });
    expect(screen.getByText("Under Launch.")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    await userEvent.type(screen.getByLabelText("Goal name"), "Part");
    await submit();
    await waitFor(() =>
      expect(h.createGoal).toHaveBeenCalledWith(
        expect.objectContaining({ parentGoalId: "p1", percent: 0 }),
      ),
    );
  });
});
