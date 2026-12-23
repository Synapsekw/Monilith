import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KanbanBoard, onCardDropped } from "@/components/boards/KanbanBoard";
import { useTouchAwareSensors } from "@/lib/dnd/sensors";
import { usePresenceFocusStore } from "@/lib/boards/presence-focus-store";

const updateBoardView = vi.fn();
vi.mock("@/lib/boards/view-actions", () => ({
  updateBoardView: (...a: unknown[]) => updateBoardView(...a),
}));

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (...a: unknown[]) => toastError(...a) },
}));

vi.mock("@/lib/dnd/sensors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dnd/sensors")>();
  return { useTouchAwareSensors: vi.fn(actual.useTouchAwareSensors) };
});

const setCell = vi.fn();
const addItem = vi.fn();
vi.mock("@/lib/boards/use-board-mutations", () => ({
  useBoardMutations: () => ({
    setCell,
    addItem,
    clearCellValue: vi.fn(),
    renameItem: vi.fn(),
  }),
}));
vi.mock("@/lib/boards/use-board-realtime", () => ({
  useBoardRealtime: vi.fn(),
}));

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  useSearchParams: () => new URLSearchParams(),
}));

// Presence: simulate another user focused (dragging) the card:i1 target so the
// per-card PresenceRing overlay renders. usePresenceFocus reads setFocus from
// the same context, so provide a no-op there too.
vi.mock("@/lib/boards/presence-context", () => ({
  useBoardPresenceContextOptional: () => ({
    selfUserId: "self",
    setFocus: vi.fn(),
    focusMap: new Map([
      [
        "card:i1",
        [
          {
            userId: "u2",
            name: "Sam",
            avatarUrl: null,
            color: "#2d9cdb",
            isSelf: false,
          },
        ],
      ],
    ]),
  }),
}));

// @tanstack/react-virtual reads offsetHeight to measure the scroll container.
// jsdom always returns 0, so the virtualizer would render no cards. Stub it to
// return a realistic value so every card falls within the visible viewport.
let originalOffsetHeight: PropertyDescriptor | undefined;
beforeEach(() => {
  originalOffsetHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetHeight",
  );
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get() {
      return 600;
    },
  });
  // PresenceRing/usePresenceFocus now read the presence focus store, not the
  // context — seed another user (Sam) focused on card:i1 so its ring renders.
  usePresenceFocusStore.getState().syncPresence({
    selfUserId: "self",
    flashTargetId: null,
    setFocus: () => {},
    focusMap: new Map([
      [
        "card:i1",
        [
          {
            userId: "u2",
            name: "Sam",
            avatarUrl: null,
            color: "#2d9cdb",
            isSelf: false,
          },
        ],
      ],
    ]),
  });
});
afterEach(() => {
  usePresenceFocusStore.getState().reset();
  if (originalOffsetHeight) {
    Object.defineProperty(
      HTMLElement.prototype,
      "offsetHeight",
      originalOffsetHeight,
    );
  }
});

function payloadFixture() {
  const status = {
    id: "status",
    board_id: "b1",
    org_id: "o1",
    kind: "status",
    name: "Status",
    position: 0,
    settings: {
      options: [
        { id: "o1", label: "Working", color: "#fdab3d" },
        { id: "o2", label: "Done", color: "#00c875" },
      ],
    },
  };
  const owner = {
    id: "owner",
    board_id: "b1",
    org_id: "o1",
    kind: "people",
    name: "Owner",
    position: 1,
    settings: {},
  };
  return {
    board: { id: "b1", org_id: "o1", name: "Board" },
    groups: [{ id: "g1", board_id: "b1" }],
    columns: [status, owner],
    items: [
      { id: "i1", name: "Card A", group_id: "g1", position: 0 },
      { id: "i2", name: "Card B", group_id: "g1", position: 1 },
    ],
    cellValues: [
      { item_id: "i1", column_id: "status", value: { optionId: "o1" } },
      { item_id: "i1", column_id: "owner", value: { userIds: ["u1", "u2"] } },
    ],
    views: [
      {
        id: "v2",
        kind: "kanban",
        name: "Kanban",
        config: { group_column_id: "status" },
      },
    ],
  } as never;
}

type TestMember = {
  userId: string;
  fullName: string | null;
  email: string | null;
  avatarUrl: string | null;
};

function renderKanban(members: TestMember[] = []) {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <KanbanBoard
        payload={payloadFixture()}
        selectedViewId="v2"
        members={members}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  setCell.mockReset();
  addItem.mockReset();
  push.mockReset();
  refresh.mockReset();
});

describe("KanbanBoard", () => {
  it("wires up the shared touch-aware sensors", () => {
    renderKanban();
    expect(useTouchAwareSensors).toHaveBeenCalled();
  });

  it("gives the Group-by select a coarse-pointer touch target (>=44px)", () => {
    renderKanban();
    const select = screen.getByLabelText("Group by");
    expect(select.className).toContain("pointer-coarse:h-11");
  });

  it("gives each add-card input a coarse-pointer touch target (>=44px)", () => {
    renderKanban();
    const input = screen.getByLabelText("Add item to Working");
    // The add-card affordance is the input + its row; assert the touch target on
    // whichever element carries the sizing (input here).
    expect(input.className).toContain("pointer-coarse:min-h-11");
  });

  it("renders the column count chip at the sanctioned chip geometry (rounded-sm, not rounded-full)", () => {
    renderKanban();
    // The "Working" lane holds exactly Card A → its count chip reads "1".
    const working = screen.getByRole("region", { name: "Working" });
    const count = within(working).getByText("1");
    expect(count).toHaveClass("rounded-sm");
    expect(count).not.toHaveClass("rounded-full");
    // Keep the accent fill + tabular figures the design mandates.
    expect(count).toHaveClass("bg-accent", "tabular-nums");
  });

  it("renders a No-status column + one column per option", () => {
    renderKanban();
    expect(screen.getByText("No status")).toBeInTheDocument();
    expect(screen.getByText("Working")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
  });

  it("folds an empty lane and opens it on click", () => {
    renderKanban();
    expect(screen.queryByLabelText("Add item to Done")).not.toBeInTheDocument();
    const open = screen.getByRole("button", { name: "Open Done, empty" });
    // The border must not take two pixels out of the 44px touch target.
    expect(open.parentElement).toHaveClass(
      "w-11",
      "pointer-coarse:box-content",
    );
    fireEvent.click(open);
    // Focus follows the control that was just replaced.
    expect(screen.getByLabelText("Add item to Done")).toHaveFocus();
    // The folded lane is still a lane: it keeps its name and takes drops.
    expect(screen.getByRole("region", { name: "Done" })).toBeInTheDocument();
  });

  it("keeps every lane open on a board with no cards", () => {
    const empty = payloadFixture() as unknown as { items: unknown[] };
    empty.items = [];
    render(
      <QueryClientProvider client={new QueryClient()}>
        <KanbanBoard
          payload={empty as never}
          selectedViewId="v2"
          members={[]}
        />
      </QueryClientProvider>,
    );
    expect(screen.getAllByPlaceholderText("Add item")).toHaveLength(3);
  });

  it("places each card under its status column", () => {
    renderKanban();
    // Card A (o1=Working) and Card B (No status)
    expect(screen.getByText("Card A")).toBeInTheDocument();
    expect(screen.getByText("Card B")).toBeInTheDocument();
  });

  it("shows a presence indicator on a card another user is manipulating", () => {
    renderKanban();
    // The mocked focusMap has another occupant (Sam) on card:i1 (Card A) but
    // none on card:i2 (Card B), so exactly one "is editing" ring renders.
    expect(screen.getByLabelText(/Sam is editing/i)).toBeInTheDocument();
    expect(screen.getAllByLabelText(/is editing/i)).toHaveLength(1);
  });

  it("sets the column's status when adding via an option column's + Add", () => {
    // addItem resolves by invoking onSuccess with the created item.
    addItem.mockImplementation(
      (
        _vars: { groupId: string; name: string },
        cb?: { onSuccess?: (item: { id: string }) => void },
      ) => cb?.onSuccess?.({ id: "new-item" }),
    );

    renderKanban();
    const input = screen.getByLabelText("Add item to Working");
    fireEvent.change(input, { target: { value: "Fresh task" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(setCell).toHaveBeenCalledWith({
      itemId: "new-item",
      columnId: "status",
      value: { optionId: "o1" },
    });
  });

  it("does not set a status when adding via the No-status column", () => {
    addItem.mockImplementation(
      (
        _vars: { groupId: string; name: string },
        cb?: { onSuccess?: (item: { id: string }) => void },
      ) => cb?.onSuccess?.({ id: "new-item" }),
    );

    renderKanban();
    const input = screen.getByLabelText("Add item to No status");
    fireEvent.change(input, { target: { value: "Fresh task" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(setCell).not.toHaveBeenCalled();
  });

  it("stacks assignee avatars on the card when a member directory is provided", () => {
    renderKanban([
      {
        userId: "u1",
        fullName: "Ada Lovelace",
        email: "ada@x.com",
        avatarUrl: null,
      },
      { userId: "u2", fullName: null, email: "grace@x.com", avatarUrl: null },
    ]);
    // fullName for u1, email fallback for u2 — two assignees collapse to an
    // avatar stack whose accessible label carries both names.
    expect(
      screen.getByLabelText("2 assigned: Ada Lovelace, grace@x.com"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
  });

  it("falls back to a people count on the card when no directory is provided", () => {
    renderKanban([]); // empty directory
    expect(screen.getByText("2 people")).toBeInTheDocument();
    expect(screen.queryByText("Unknown")).not.toBeInTheDocument();
  });

  it("uses singular 'person' for a single assignee in the count-fallback", () => {
    const qc = new QueryClient();
    const payload = payloadFixture() as unknown as {
      cellValues: Array<{ item_id: string; column_id: string; value: unknown }>;
    };
    // Override card i1's owner cell to a single assignee.
    payload.cellValues = payload.cellValues.map((c) =>
      c.column_id === "owner" ? { ...c, value: { userIds: ["u1"] } } : c,
    );
    render(
      <QueryClientProvider client={qc}>
        <KanbanBoard
          payload={payload as never}
          selectedViewId="v2"
          members={[]}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText("1 person")).toBeInTheDocument();
  });
});

describe("KanbanCard fields", () => {
  it("surfaces a non-grouping status pill, a date, and a percent on the card", () => {
    const qc = new QueryClient();
    const base = payloadFixture() as unknown as {
      columns: Array<Record<string, unknown>>;
      cellValues: Array<{ item_id: string; column_id: string; value: unknown }>;
    };
    base.columns.push(
      {
        id: "stakeholder",
        board_id: "b1",
        org_id: "o1",
        kind: "status",
        name: "Stakeholder",
        position: 2,
        settings: { options: [{ id: "s1", label: "Acme", color: "#66ccff" }] },
      },
      {
        id: "due",
        board_id: "b1",
        org_id: "o1",
        kind: "date",
        name: "Due",
        position: 3,
        settings: {},
      },
      {
        id: "progress",
        board_id: "b1",
        org_id: "o1",
        kind: "percent",
        name: "Progress",
        position: 4,
        settings: {},
      },
    );
    base.cellValues.push(
      { item_id: "i1", column_id: "stakeholder", value: { optionId: "s1" } },
      { item_id: "i1", column_id: "due", value: { date: "2020-06-10" } },
      { item_id: "i1", column_id: "progress", value: { percent: 40 } },
    );

    render(
      <QueryClientProvider client={qc}>
        <KanbanBoard payload={base as never} selectedViewId="v2" members={[]} />
      </QueryClientProvider>,
    );

    // Non-grouping status renders as a pill; the grouping "Status" column is the
    // lane and is not duplicated as a card pill.
    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    // Date is formatted (month short) — assert the year/day survive formatting.
    expect(screen.getByText(/2020/)).toBeInTheDocument();
    // A bare date or number says nothing without its column name.
    expect(screen.getByText("Due")).toBeInTheDocument();
    expect(screen.getByText("Progress")).toBeInTheDocument();
  });
});

// Two status columns so the Group-by select has something to switch to.
function twoStatusPayload() {
  const status = {
    id: "status",
    board_id: "b1",
    org_id: "o1",
    kind: "status",
    name: "Status",
    position: 0,
    settings: {
      options: [
        { id: "o1", label: "Working", color: "#fdab3d" },
        { id: "o2", label: "Done", color: "#00c875" },
      ],
    },
  };
  const stage = {
    id: "stage",
    board_id: "b1",
    org_id: "o1",
    kind: "status",
    name: "Stage",
    position: 1,
    settings: {
      options: [
        { id: "s1", label: "Todo", color: "#66ccff" },
        { id: "s2", label: "Shipped", color: "#9d99ff" },
      ],
    },
  };
  return {
    board: { id: "b1", org_id: "o1", name: "Board" },
    groups: [{ id: "g1", board_id: "b1" }],
    columns: [status, stage],
    items: [{ id: "i1", name: "Card A", group_id: "g1", position: 0 }],
    cellValues: [
      { item_id: "i1", column_id: "status", value: { optionId: "o1" } },
    ],
    views: [
      {
        id: "v2",
        kind: "kanban",
        name: "Kanban",
        config: { group_column_id: "status" },
      },
    ],
  } as never;
}

describe("KanbanBoard Group-by (B3: instant regroup, background persist)", () => {
  beforeEach(() => {
    updateBoardView.mockReset();
    toastError.mockReset();
  });

  it("regroups instantly and persists via updateBoardView without a router.refresh", async () => {
    updateBoardView.mockResolvedValue({ ok: true, data: undefined });
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <KanbanBoard
          payload={twoStatusPayload()}
          selectedViewId="v2"
          members={[]}
        />
      </QueryClientProvider>,
    );

    // Grouped by Status → lanes (regions) are the Status options.
    expect(screen.getByRole("region", { name: "Working" })).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Todo" }),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Group by"), {
      target: { value: "stage" },
    });

    // Regroup is synchronous: the Stage lanes appear immediately (no await).
    expect(screen.getByRole("region", { name: "Todo" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Shipped" })).toBeInTheDocument();
    expect((screen.getByLabelText("Group by") as HTMLSelectElement).value).toBe(
      "stage",
    );

    // Persisted in the background; the whole board is never refetched.
    expect(updateBoardView).toHaveBeenCalledWith({
      viewId: "v2",
      config: { group_column_id: "stage" },
    });
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(toastError).not.toHaveBeenCalled());
  });

  it("reverts the override and surfaces an error when the persist fails", async () => {
    updateBoardView.mockResolvedValue({ ok: false, error: "nope" });
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <KanbanBoard
          payload={twoStatusPayload()}
          selectedViewId="v2"
          members={[]}
        />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText("Group by"), {
      target: { value: "stage" },
    });
    // Optimistically switched.
    expect(screen.getByRole("region", { name: "Todo" })).toBeInTheDocument();

    // After the failed persist the override reverts to Status grouping and the
    // error surfaces via a toast.
    await waitFor(() =>
      expect(
        (screen.getByLabelText("Group by") as HTMLSelectElement).value,
      ).toBe("status"),
    );
    expect(
      screen.queryByRole("region", { name: "Todo" }),
    ).not.toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(
      "Couldn't change the grouping — your change was undone.",
      { description: "nope" },
    );
  });
});

describe("KanbanBoard quick-add (optimistic)", () => {
  it("adds a card by tapping once, keeping the lane and ignoring blank names", () => {
    renderKanban();
    const input = screen.getByLabelText("Add item to Working");
    const submit = screen.getByRole("button", {
      name: "Create item in Working",
    });
    expect(submit).toBeDisabled();
    fireEvent.change(input, { target: { value: "  Touch card  " } });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(addItem).toHaveBeenCalledTimes(1);
    expect(addItem).toHaveBeenCalledWith(
      {
        groupId: "g1",
        name: "Touch card",
        cell: { columnId: "status", value: { optionId: "o1" } },
      },
      expect.anything(),
    );
    expect(input).toHaveValue("");
  });

  function quickAdd(label: string, text: string) {
    renderKanban();
    const input = screen.getByLabelText(`Add item to ${label}`);
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: "Enter" });
    return input;
  }

  it("passes the column's status as the add's optimistic cell, so the temp card paints in this column", () => {
    const input = quickAdd("Working", "New card");
    expect(addItem).toHaveBeenCalledWith(
      {
        groupId: "g1",
        name: "New card",
        cell: { columnId: "status", value: { optionId: "o1" } },
      },
      expect.anything(),
    );
    // Optimistic: nothing to wait for, so the input clears and stays usable.
    expect(input).toHaveValue("");
    expect(input).toBeEnabled();
  });

  it("still persists the status against the real id once the row reconciles", () => {
    quickAdd("Working", "New card");
    const callbacks = addItem.mock.calls[0][1] as {
      onSuccess: (item: { id: string }) => void;
    };
    callbacks.onSuccess({ id: "srv1" });
    expect(setCell).toHaveBeenCalledWith({
      itemId: "srv1",
      columnId: "status",
      value: { optionId: "o1" },
    });
  });

  it("sends no cell for the No-status column", () => {
    quickAdd("No status", "Unsorted");
    expect(addItem).toHaveBeenCalledWith(
      { groupId: "g1", name: "Unsorted", cell: undefined },
      expect.anything(),
    );
  });

  it("names the failed card in the inline error and hands the text back", () => {
    const input = quickAdd("Working", "New card");
    const callbacks = addItem.mock.calls[0][1] as {
      onError: (e: Error) => void;
    };
    act(() => callbacks.onError(new Error("boom")));
    expect(screen.getByRole("alert")).toHaveTextContent(
      `Couldn't add "New card" — boom`,
    );
    expect(input).toHaveValue("New card");
  });
});

describe("onCardDropped", () => {
  it("ignores a drop of a still-optimistic card", () => {
    // Temp-row rule (@/lib/boards/optimistic-id): the id is not on the server
    // yet, so the write 404s, rolls back and toasts — misleading the user about
    // a drag that visually succeeded.
    const setCellFn = vi.fn();
    const clear = vi.fn();
    onCardDropped(
      "optimistic-11111111-1111-4111-8111-111111111111",
      "__no_status__",
      { id: "o2", optionId: "o2" } as never,
      "status",
      setCellFn,
      clear,
    );
    expect(setCellFn).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it("drop on an option writes the status cell", () => {
    const setCellFn = vi.fn();
    const clear = vi.fn();
    onCardDropped(
      "i2",
      "__no_status__",
      { id: "o2", optionId: "o2" } as never,
      "status",
      setCellFn,
      clear,
    );
    expect(setCellFn).toHaveBeenCalledWith({
      itemId: "i2",
      columnId: "status",
      value: { optionId: "o2" },
    });
  });

  it("drop on No-status clears the cell", () => {
    const setCellFn = vi.fn();
    const clear = vi.fn();
    onCardDropped(
      "i1",
      "o1",
      { id: "__no_status__", optionId: null } as never,
      "status",
      setCellFn,
      clear,
    );
    expect(clear).toHaveBeenCalledWith({ itemId: "i1", columnId: "status" });
  });

  it("drop on the same column is a no-op", () => {
    const setCellFn = vi.fn();
    const clear = vi.fn();
    onCardDropped(
      "i1",
      "o1",
      { id: "o1", optionId: "o1" } as never,
      "status",
      setCellFn,
      clear,
    );
    expect(setCellFn).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });
});

describe("KanbanCard priority pill", () => {
  function priorityPayload() {
    const base = payloadFixture() as unknown as {
      columns: Array<Record<string, unknown>>;
      cellValues: Array<{ item_id: string; column_id: string; value: unknown }>;
      items: Array<Record<string, unknown>>;
      dependencies?: Array<Record<string, unknown>>;
    };
    base.columns.push({
      id: "prio",
      board_id: "b1",
      org_id: "o1",
      kind: "priority",
      name: "Priority",
      position: 5,
      settings: {},
    });
    // Card A gets 2 direct dependents (auto-critical); Card B stays unset.
    base.dependencies = [
      {
        id: "d1",
        board_id: "b1",
        org_id: "o1",
        predecessor_id: "i1",
        successor_id: "i2",
        created_at: "2026-07-01T10:00:00Z",
      },
      {
        id: "d2",
        board_id: "b1",
        org_id: "o1",
        predecessor_id: "i1",
        successor_id: "i3",
        created_at: "2026-07-01T10:00:00Z",
      },
    ];
    base.items.push({
      id: "i3",
      name: "Card C",
      group_id: "g1",
      position: 2,
    });
    return base as never;
  }

  it("shows the auto-critical pill on a card with 2+ dependents only", () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <KanbanBoard
          payload={priorityPayload()}
          selectedViewId="v2"
          members={[]}
        />
      </QueryClientProvider>,
    );
    // Card A (i1) has two dependents → auto pill with the count explanation.
    expect(
      screen.getByLabelText("Critical (auto) — 2 items depend on this"),
    ).toBeInTheDocument();
    // Unset cards below the threshold render no priority text at all.
    expect(screen.queryByText("Normal")).not.toBeInTheDocument();
    expect(screen.getAllByText("Critical")).toHaveLength(1);
  });
});

describe("KanbanBoard view-only access", () => {
  function renderAs(access: "owner" | "viewer", payload = payloadFixture()) {
    const qc = new QueryClient();
    return render(
      <QueryClientProvider client={qc}>
        <KanbanBoard
          payload={payload}
          selectedViewId="v2"
          members={[]}
          access={access}
        />
      </QueryClientProvider>,
    );
  }
  function card(name: string): HTMLElement {
    return screen.getByText(name).closest("article") as HTMLElement;
  }

  beforeEach(() => {
    updateBoardView.mockReset();
  });

  it("gives a viewer no inline add-card input", () => {
    renderAs("viewer");
    expect(screen.queryByLabelText("Add item to Working")).toBeNull();
    expect(screen.queryByLabelText("Add item to No status")).toBeNull();
    expect(addItem).not.toHaveBeenCalled();
  });

  it("does not make a viewer's cards draggable (mouse, touch or keyboard)", () => {
    renderAs("viewer");
    const a = card("Card A");
    // dnd-kit marks a draggable with these; a viewer's card carries neither
    // the listeners nor the attributes, so no sensor can pick it up.
    expect(a).not.toHaveAttribute("aria-roledescription");
    expect(a).not.toHaveAttribute("tabindex");
    expect(a.className).not.toContain("cursor-grab");
  });

  it("regroups for a viewer locally without saving the view config", () => {
    const base = payloadFixture() as unknown as {
      columns: Array<Record<string, unknown>>;
    };
    base.columns.push({
      id: "stage",
      board_id: "b1",
      org_id: "o1",
      kind: "status",
      name: "Stage",
      position: 2,
      settings: { options: [{ id: "s1", label: "Alpha", color: "#579bfc" }] },
    });
    renderAs("viewer", base as never);
    fireEvent.change(screen.getByLabelText("Group by"), {
      target: { value: "stage" },
    });
    expect(screen.getByRole("region", { name: "Alpha" })).toBeInTheDocument();
    expect(updateBoardView).not.toHaveBeenCalled();
  });

  it("keeps an editor's cards draggable and the add-card input", () => {
    renderAs("owner");
    const a = card("Card A");
    expect(a).toHaveAttribute("aria-roledescription", "draggable");
    expect(a.className).toContain("cursor-grab");
    expect(screen.getByLabelText("Add item to Working")).toBeInTheDocument();
  });
});
