import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const updateBoardWorkSettings = vi.fn();
vi.mock("@/lib/boards/actions/work-settings", () => ({
  updateBoardWorkSettings: (...a: unknown[]) => updateBoardWorkSettings(...a),
}));

import { WorkTrackingDialog } from "./WorkTrackingDialog";

const BOARD = "11111111-1111-4111-8111-111111111111";
const STATUS_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_STATUS_ID = "77777777-7777-4777-8777-777777777777";
const DUE_ID = "44444444-4444-4444-8444-444444444444";

const columns = [
  {
    id: OTHER_STATUS_ID,
    name: "Priority",
    kind: "status",
    position: 2,
    settings: {
      options: [
        { id: "p1", label: "High", color: "#e2445c" },
        { id: "p2", label: "Low", color: "#579bfc" },
      ],
    },
  },
  {
    id: STATUS_ID,
    name: "Status",
    kind: "status",
    position: 1,
    settings: {
      options: [
        { id: "o1", label: "Working", color: "#fdab3d" },
        { id: "o2", label: "Done", color: "#00c875" },
        { id: "o3", label: "Completed", color: "#00c875" },
      ],
    },
  },
  { id: DUE_ID, name: "Due", kind: "date", position: 3, settings: {} },
  { id: "t1", name: "Notes", kind: "text", position: 4, settings: {} },
];

const NO_ROLES = {
  ownerColumnId: null as string | null,
  supportColumnId: null as string | null,
  startColumnId: null as string | null,
};
const AUTOMATIC = {
  statusColumnId: null,
  doneOptionIds: null,
  dueColumnId: null,
  ...NO_ROLES,
};

function setup(
  props: Partial<React.ComponentProps<typeof WorkTrackingDialog>> = {},
) {
  const onOpenChange = vi.fn();
  render(
    <WorkTrackingDialog
      open
      onOpenChange={onOpenChange}
      boardId={BOARD}
      columns={columns}
      current={AUTOMATIC}
      {...props}
    />,
  );
  return { onOpenChange };
}

beforeEach(() => {
  vi.clearAllMocks();
  updateBoardWorkSettings.mockResolvedValue({ ok: true, data: undefined });
});

describe("WorkTrackingDialog", () => {
  it("shows the automatic guesses when nothing is chosen", () => {
    setup();
    expect(screen.getByLabelText("Status column")).toHaveDisplayValue(
      "Automatic (Status)",
    );
    expect(screen.getByLabelText("Due date column")).toHaveDisplayValue(
      "Automatic (Due)",
    );
    expect(screen.getByText(/currently treated as done/i)).toHaveTextContent(
      "Done, Completed",
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("previews the due column the view will guess, not the first by position", () => {
    setup({
      columns: [
        ...columns,
        { id: "d0", name: "Start", kind: "date", position: 0, settings: {} },
        { id: "d1", name: "Calendar", kind: "date", position: 1, settings: {} },
      ],
    });
    expect(screen.getByLabelText("Due date column")).toHaveDisplayValue(
      "Automatic (Due)",
    );
  });

  it("previews cancelled as done and negated labels as open", () => {
    setup({
      columns: columns.map((c) =>
        c.id === STATUS_ID
          ? {
              ...c,
              settings: {
                options: [
                  { id: "o1", label: "Incomplete", color: "#fdab3d" },
                  { id: "o2", label: "Cancelled", color: "#c4c4c4" },
                  { id: "o3", label: "Not done", color: "#e2445c" },
                  { id: "o4", label: "Done", color: "#00c875" },
                ],
              },
            }
          : c,
      ),
    });
    expect(screen.getByText(/currently treated as done/i)).toHaveTextContent(
      /^Currently treated as done: Cancelled, Done$/,
    );
  });

  it("explains the label guess under a chosen status column", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(screen.getByLabelText("Status column"), STATUS_ID);
    expect(
      screen.getByText(
        "Leave all unticked to treat options named like Done, Complete or Cancelled as done.",
      ),
    ).toBeInTheDocument();
  });

  it("previews the label guess for an explicitly chosen column while nothing is ticked", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(screen.getByLabelText("Status column"), STATUS_ID);
    expect(screen.getByText(/currently treated as done/i)).toHaveTextContent(
      /^Currently treated as done: Done, Completed$/,
    );
    await user.click(screen.getByRole("checkbox", { name: "Working" }));
    expect(screen.queryByText(/currently treated as done/i)).toBeNull();
    await user.selectOptions(
      screen.getByLabelText("Status column"),
      OTHER_STATUS_ID,
    );
    expect(
      screen.getByText(
        "No option looks like done yet, so every item counts as open.",
      ),
    ).toBeInTheDocument();
  });

  it("offers only status columns as status and only date columns as due", () => {
    setup();
    const status = screen.getByLabelText("Status column");
    const due = screen.getByLabelText("Due date column");
    expect(status).not.toHaveTextContent("Notes");
    expect(status).not.toHaveTextContent("Due");
    expect(due).toHaveTextContent("Due");
    expect(due).not.toHaveTextContent("Status");
  });

  it("saves the chosen status column and ticked done option", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(screen.getByLabelText("Status column"), STATUS_ID);
    await user.click(screen.getByRole("checkbox", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateBoardWorkSettings).toHaveBeenCalledWith({
        boardId: BOARD,
        statusColumnId: STATUS_ID,
        doneOptionIds: ["o2"],
        dueColumnId: null,
        ...NO_ROLES,
      }),
    );
  });

  it("starts from the saved selection", () => {
    setup({
      current: {
        statusColumnId: STATUS_ID,
        doneOptionIds: ["o3"],
        dueColumnId: DUE_ID,
        ...NO_ROLES,
      },
    });
    expect(screen.getByLabelText("Status column")).toHaveDisplayValue("Status");
    expect(screen.getByRole("checkbox", { name: "Completed" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Done" })).not.toBeChecked();
    expect(screen.getByLabelText("Due date column")).toHaveDisplayValue("Due");
  });

  it("clears the done options when the status column goes back to automatic", async () => {
    const user = userEvent.setup();
    setup({
      current: {
        statusColumnId: STATUS_ID,
        doneOptionIds: ["o2"],
        dueColumnId: null,
        ...NO_ROLES,
      },
    });
    expect(screen.getByRole("checkbox", { name: "Done" })).toBeChecked();
    await user.selectOptions(screen.getByLabelText("Status column"), "");
    expect(screen.queryByRole("checkbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateBoardWorkSettings).toHaveBeenCalledWith({
        boardId: BOARD,
        statusColumnId: null,
        doneOptionIds: null,
        dueColumnId: null,
        ...NO_ROLES,
      }),
    );
  });

  it("drops ticked options when a different status column is chosen", async () => {
    const user = userEvent.setup();
    setup({
      current: {
        statusColumnId: STATUS_ID,
        doneOptionIds: ["o2"],
        dueColumnId: null,
        ...NO_ROLES,
      },
    });
    await user.selectOptions(
      screen.getByLabelText("Status column"),
      OTHER_STATUS_ID,
    );
    expect(screen.getByRole("checkbox", { name: "High" })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateBoardWorkSettings).toHaveBeenCalledWith({
        boardId: BOARD,
        statusColumnId: OTHER_STATUS_ID,
        doneOptionIds: null,
        dueColumnId: null,
        ...NO_ROLES,
      }),
    );
  });

  it("shows the error and stays open when the save fails", async () => {
    const user = userEvent.setup();
    updateBoardWorkSettings.mockResolvedValue({ ok: false, error: "x" });
    const { onOpenChange } = setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("x")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("closes and reports the saved values on success", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const { onOpenChange } = setup({ onSaved });
    await user.selectOptions(screen.getByLabelText("Due date column"), DUE_ID);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSaved).toHaveBeenCalledWith({
      statusColumnId: null,
      doneOptionIds: null,
      dueColumnId: DUE_ID,
      ...NO_ROLES,
    });
  });

  it("explains a board with no status column", () => {
    setup({ columns: columns.filter((c) => c.kind !== "status") });
    expect(
      screen.getByText(
        "This board has no status column, so every item counts as open.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByLabelText("Status column")).toBeNull();
  });

  it("cannot be closed while a save is pending", async () => {
    const user = userEvent.setup();
    let resolve!: (v: unknown) => void;
    updateBoardWorkSettings.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const { onOpenChange } = setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    resolve({ ok: false, error: "late failure" });
    expect(await screen.findByText("late failure")).toBeInTheDocument();
    // Settled: closing works again.
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  describe("owner, support and start", () => {
    const col = (id: string, name: string, kind: string, position: number) => ({
      id,
      name,
      kind,
      position,
      settings: {},
    });
    const planning = [
      ...columns,
      col("sup", "Support", "people", 5),
      col("own", "Owner", "people", 6),
      col("start", "Start", "date", 7),
    ];

    it("shows which columns are picked automatically", () => {
      setup({ columns: planning });
      expect(screen.getByLabelText("Owner column")).toHaveDisplayValue(
        "Automatic (Owner)",
      );
      expect(screen.getByLabelText("Support column")).toHaveDisplayValue(
        "Automatic (Support)",
      );
      expect(screen.getByLabelText("Start date column")).toHaveDisplayValue(
        "Automatic (Start)",
      );
    });

    it("says so when a board has no such column", () => {
      setup();
      for (const label of ["Owner column", "Support column"])
        expect(screen.getByLabelText(label)).toHaveDisplayValue(
          "Automatic (none)",
        );
      expect(screen.getByLabelText("Start date column")).toHaveDisplayValue(
        "Automatic (none)",
      );
    });

    it("saves chosen columns", async () => {
      const user = userEvent.setup();
      setup({ columns: planning });
      await user.selectOptions(screen.getByLabelText("Owner column"), "sup");
      await user.selectOptions(
        screen.getByLabelText("Start date column"),
        "start",
      );
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() =>
        expect(updateBoardWorkSettings).toHaveBeenCalledWith({
          boardId: BOARD,
          ...AUTOMATIC,
          ownerColumnId: "sup",
          startColumnId: "start",
        }),
      );
    });

    it("does not offer one column for two roles", async () => {
      const user = userEvent.setup();
      setup({ columns: planning });
      await user.selectOptions(screen.getByLabelText("Owner column"), "sup");
      const support = screen.getByLabelText("Support column");
      expect(
        within(support).getByRole("option", { name: "Support" }),
      ).toBeDisabled();
      // The guess moves on too: Support is taken, and Owner is not a supporter.
      expect(support).toHaveDisplayValue("Automatic (none)");
      const due = screen.getByLabelText("Due date column");
      await user.selectOptions(due, "Due");
      const start = screen.getByLabelText("Start date column");
      expect(within(start).getByRole("option", { name: "Due" })).toBeDisabled();
    });

    it("explains why the automatic due date cannot also be the start", async () => {
      const user = userEvent.setup();
      setup({
        columns: [
          col("a", "Starts on", "date", 1),
          col("b", "Wraps up", "date", 2),
        ],
      });
      const save = screen.getByRole("button", { name: "Save" });
      const start = screen.getByLabelText("Start date column");
      await user.selectOptions(start, "a");
      expect(
        screen.getByText(/Starts on is also the due date/),
      ).toBeInTheDocument();
      expect(save).toBeDisabled();
      await user.selectOptions(screen.getByLabelText("Due date column"), "b");
      expect(screen.queryByText(/is also the due date/)).toBeNull();
      expect(save).toBeEnabled();
    });

    it("asks for a choice when several columns could be the owner", async () => {
      const user = userEvent.setup();
      setup({
        columns: [
          col("a", "Engineer", "people", 1),
          col("b", "Reviewer", "people", 2),
        ],
      });
      const prompt = /more than one column could be the owner/i;
      expect(screen.getByText(prompt)).toBeInTheDocument();
      await user.selectOptions(screen.getByLabelText("Owner column"), "b");
      expect(screen.queryByText(prompt)).toBeNull();
    });

    it("previews what the choice means for the loaded items", async () => {
      const user = userEvent.setup();
      const cell = (item_id: string, column_id: string, value: unknown) => ({
        item_id,
        column_id,
        value,
      });
      setup({
        columns: planning,
        getPreviewData: () =>
          ({
            items: ["i1", "i2", "i3"].map((id) => ({ id, parent_id: null })),
            cellValues: [
              cell("i1", "own", { userIds: ["u1"] }),
              cell("i2", "sup", { userIds: ["u2"] }),
              cell("i1", "start", { date: "2026-03-09" }),
              cell("i1", DUE_ID, { date: "2026-03-02" }),
            ],
          }) as never,
      });
      expect(
        screen.getByText("1 of 3 items has an owner."),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "1 item only has someone supporting, so it counts as having no owner.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "1 item starts after it is due, so Workload ignores its start.",
        ),
      ).toBeInTheDocument();
      await user.selectOptions(screen.getByLabelText("Owner column"), "sup");
      expect(screen.queryByText(/only has someone supporting/)).toBeNull();
    });
  });
});
