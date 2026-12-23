import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from "vitest";
import { usePresenceFocusStore } from "@/lib/boards/presence-focus-store";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CalendarBoard } from "@/components/boards/CalendarBoard";

const updateBoardView = vi.fn();
vi.mock("@/lib/boards/view-actions", () => ({
  updateBoardView: (...a: unknown[]) => updateBoardView(...a),
}));

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (...a: unknown[]) => toastError(...a) },
}));
import {
  BoardPresenceProvider,
  type BoardPresenceContextValue,
} from "@/lib/boards/presence-context";
import type { RosterOccupant } from "@/lib/boards/presence-types";

const setCell = vi.fn();
const addItem = vi.fn();
const clearCellValue = vi.fn();
vi.mock("@/lib/boards/use-board-mutations", () => ({
  useBoardMutations: () => ({
    setCell,
    addItem,
    clearCellValue,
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
}));

// Spy on the shared touch-aware sensor hook (still delegating to the real
// implementation so dnd-kit gets valid sensors). Lets us assert the calendar
// event-drag DndContext consumes it. See the TOUCH Batch-2 calendar spec §5/§7.
const touchSensorsSpy = vi.fn();
vi.mock("@/lib/dnd/sensors", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/dnd/sensors")>(
      "@/lib/dnd/sensors",
    );
  return {
    useTouchAwareSensors: () => {
      touchSensorsSpy();
      return actual.useTouchAwareSensors();
    },
  };
});

// 2026-06-16 is "today" per system-reminder. Our dated item falls in June 2026.
const DATE_COL_ID = "d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1";
const VIEW_ID = "vvvvvvvv-vvvv-4vvv-8vvv-vvvvvvvvvvvv";

function payloadFixture(end?: string) {
  return {
    board: { id: "b1", org_id: "o1", name: "My Board" },
    groups: [{ id: "g1", board_id: "b1" }],
    columns: [
      {
        id: DATE_COL_ID,
        board_id: "b1",
        org_id: "o1",
        kind: "date",
        name: "Due Date",
        position: 0,
        settings: {},
      },
    ],
    items: [
      { id: "i1", name: "Dated Item", group_id: "g1", position: 0 },
      { id: "i3", name: "Undated Item", group_id: "g1", position: 1 },
    ],
    cellValues: [
      {
        item_id: "i1",
        column_id: DATE_COL_ID,
        value: { date: "2026-06-10", end },
        board_id: "b1",
        org_id: "o1",
        updated_at: "2026-06-01T00:00:00Z",
      },
    ],
    views: [
      {
        id: VIEW_ID,
        kind: "calendar",
        name: "Calendar",
        config: { date_column_id: DATE_COL_ID },
        board_id: "b1",
        org_id: "o1",
        position: 0,
        created_at: "2026-06-01T00:00:00Z",
        updated_at: "2026-06-01T00:00:00Z",
      },
    ],
  } as never;
}

function renderCalendar(end?: string) {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <CalendarBoard
        payload={payloadFixture(end)}
        members={[]}
        selectedViewId={VIEW_ID}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  setCell.mockReset();
  addItem.mockReset();
  push.mockReset();
  refresh.mockReset();
  touchSensorsSpy.mockReset();
});

describe("CalendarBoard touch event-drag sensors", () => {
  it("consumes the shared touch-aware sensors for the calendar DndContext", () => {
    // Default render is month mode, which mounts the drag DndContext.
    renderCalendar();
    expect(touchSensorsSpy).toHaveBeenCalled();
  });
});

describe("CalendarBoard", () => {
  it("renders the 7 weekday headers", () => {
    renderCalendar();
    // All 7 day abbreviations should be present.
    for (const day of ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]) {
      expect(screen.getByText(day)).toBeInTheDocument();
    }
  });

  it("renders a dated item on the grid", () => {
    renderCalendar();
    expect(screen.getByText("Dated Item")).toBeInTheDocument();
  });

  it("does not render an Unscheduled section", () => {
    renderCalendar();
    expect(screen.queryByText(/unscheduled/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Undated Item")).not.toBeInTheDocument();
  });

  it("switches to Week mode without any router navigation", () => {
    renderCalendar();
    fireEvent.click(screen.getByRole("tab", { name: /week/i }));
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("switches to Agenda mode and lists the dated item", () => {
    renderCalendar();
    fireEvent.click(screen.getByRole("tab", { name: /agenda/i }));
    expect(screen.getByText("Dated Item")).toBeInTheDocument();
  });

  it("renders a date-column picker with the configured column selected", () => {
    renderCalendar();
    const select = screen.getByRole("combobox", { name: /date column/i });
    expect(select).toBeInTheDocument();
    expect((select as HTMLSelectElement).value).toBe(DATE_COL_ID);
  });

  it("shows the board name in the header", () => {
    renderCalendar();
    expect(screen.getByText("My Board")).toBeInTheDocument();
  });
});

function openItemParam(): string | null {
  return new URLSearchParams(window.location.search).get("item");
}

describe("CalendarBoard — open item (no editable columns → legacy panel)", () => {
  beforeEach(() => {
    // Reset the URL so `?item=` assertions don't leak across tests.
    window.history.pushState({}, "", "/");
  });

  // The default fixture has no status/percent column, so a tap must keep
  // today's behavior: straight to the ItemPanel, never an empty peek.
  it("opens the item panel (sets ?item=<id>) when a month-view event is clicked", () => {
    renderCalendar();
    fireEvent.click(screen.getByText("Dated Item"));
    expect(openItemParam()).toBe("i1");
    expect(
      screen.queryByRole("dialog", { name: /^edit /i }),
    ).not.toBeInTheDocument();
  });

  it("opens the item panel when an event is activated with Enter", () => {
    renderCalendar();
    const bar = screen.getByText("Dated Item").closest("[tabindex]")!;
    fireEvent.keyDown(bar, { key: "Enter" });
    expect(openItemParam()).toBe("i1");
  });

  it("opens the item panel when an agenda row is clicked", () => {
    renderCalendar();
    fireEvent.click(screen.getByRole("tab", { name: /agenda/i }));
    fireEvent.click(screen.getByText("Dated Item"));
    expect(openItemParam()).toBe("i1");
  });
});

const STATUS_COL_ID = "s1s1s1s1-s1s1-4s1s-8s1s-s1s1s1s1s1s1";
const PERCENT_COL_ID = "p1p1p1p1-p1p1-4p1p-8p1p-p1p1p1p1p1p1";

/** Fixture with a status column (with options) + a percent column so taps
 * open the quick-edit peek instead of the panel. */
function editablePayload() {
  const base = payloadFixture() as unknown as {
    columns: Array<Record<string, unknown>>;
    cellValues: Array<Record<string, unknown>>;
  };
  base.columns.push(
    {
      id: STATUS_COL_ID,
      board_id: "b1",
      org_id: "o1",
      kind: "status",
      name: "Status",
      position: 1,
      settings: {
        options: [
          { id: "o1", label: "Done", color: "#00854d" },
          { id: "o2", label: "Stuck", color: "#d83a52" },
        ],
      },
    },
    {
      id: PERCENT_COL_ID,
      board_id: "b1",
      org_id: "o1",
      kind: "percent",
      name: "% complete",
      position: 2,
      settings: {},
    },
  );
  base.cellValues.push({
    item_id: "i1",
    column_id: STATUS_COL_ID,
    value: { optionId: "o1" },
    board_id: "b1",
    org_id: "o1",
    updated_at: "2026-06-01T00:00:00Z",
  });
  return base as never;
}

function renderCalendarWithStatusAndPercent() {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <CalendarBoard
        payload={editablePayload()}
        members={[]}
        selectedViewId={VIEW_ID}
      />
    </QueryClientProvider>,
  );
}

describe("CalendarBoard — quick-edit peek", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/");
    setCell.mockReset();
    clearCellValue.mockReset();
  });

  it("opens the quick-edit peek on event click instead of the item panel", () => {
    renderCalendarWithStatusAndPercent();
    fireEvent.click(screen.getByLabelText("Dated Item")); // the EventBar chip
    expect(
      screen.getByRole("dialog", { name: "Edit Dated Item" }),
    ).toBeInTheDocument();
    expect(openItemParam()).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("commits a status pick from the peek through setCell and stays open", () => {
    renderCalendarWithStatusAndPercent();
    fireEvent.click(screen.getByLabelText("Dated Item"));
    fireEvent.click(screen.getByRole("option", { name: "Stuck" }));
    expect(setCell).toHaveBeenCalledWith({
      itemId: "i1",
      columnId: STATUS_COL_ID,
      value: { optionId: "o2" },
    });
    expect(
      screen.getByRole("dialog", { name: "Edit Dated Item" }),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("the peek's Open button pushes ?item= via the History API (no RSC nav)", () => {
    renderCalendarWithStatusAndPercent();
    fireEvent.click(screen.getByLabelText("Dated Item"));
    fireEvent.click(screen.getByRole("button", { name: /open/i }));
    expect(openItemParam()).toBe("i1");
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("opens the peek from an agenda row too", () => {
    renderCalendarWithStatusAndPercent();
    fireEvent.click(screen.getByRole("tab", { name: /agenda/i }));
    fireEvent.click(screen.getByText("Dated Item"));
    expect(
      screen.getByRole("dialog", { name: "Edit Dated Item" }),
    ).toBeInTheDocument();
    expect(openItemParam()).toBeNull();
  });
});

function occupant(over: Partial<RosterOccupant>): RosterOccupant {
  return {
    userId: "u2",
    name: "Sam",
    avatarUrl: null,
    color: "#2d9cdb",
    isSelf: false,
    ...over,
  };
}

function presenceValue(
  focusMap: Map<string, RosterOccupant[]>,
  selfUserId = "self",
): BoardPresenceContextValue {
  return {
    roster: [],
    focusMap,
    setFocus: vi.fn(),
    selfUserId,
    selfFocusTargetId: null,
    channelStatus: "SUBSCRIBED",
    flashTargetId: null,
  };
}

function renderCalendarWithPresence(presence: BoardPresenceContextValue) {
  // PresenceRing/usePresenceFocus read the presence focus store now — seed it.
  usePresenceFocusStore.getState().syncPresence({
    focusMap: presence.focusMap,
    flashTargetId: presence.flashTargetId,
    selfUserId: presence.selfUserId,
    setFocus: presence.setFocus,
  });
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <BoardPresenceProvider value={presence}>
        <CalendarBoard
          payload={payloadFixture()}
          members={[]}
          selectedViewId={VIEW_ID}
        />
      </BoardPresenceProvider>
    </QueryClientProvider>,
  );
}

describe("CalendarBoard event presence ring (8c)", () => {
  afterEach(() => usePresenceFocusStore.getState().reset());
  it("shows an editing indicator on an event another user is manipulating", () => {
    // payloadFixture dates item i1 → target event:i1
    const focusMap = new Map([["event:i1", [occupant({ name: "Sam" })]]]);
    renderCalendarWithPresence(presenceValue(focusMap));
    expect(screen.getByLabelText(/Sam is editing/i)).toBeInTheDocument();
    expect(screen.getAllByLabelText(/is editing/i)).toHaveLength(1);
  });

  it("does not show a ring for the local (self) user's own focus", () => {
    const focusMap = new Map([
      ["event:i1", [occupant({ userId: "self", isSelf: true })]],
    ]);
    renderCalendarWithPresence(presenceValue(focusMap, "self"));
    expect(screen.queryByLabelText(/is editing/i)).not.toBeInTheDocument();
  });
});

const DATE_COL_2 = "d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2";

// Two date columns so the picker has something to switch to. Only the first
// column carries a cell for the dated item, so switching re-lays the grid.
function twoDatePayload() {
  const base = payloadFixture() as unknown as {
    columns: Array<Record<string, unknown>>;
  };
  base.columns.push({
    id: DATE_COL_2,
    board_id: "b1",
    org_id: "o1",
    kind: "date",
    name: "Kickoff",
    position: 1,
    settings: {},
  });
  return base as never;
}

describe("CalendarBoard date column (B3: instant re-layout, background persist)", () => {
  beforeEach(() => {
    updateBoardView.mockReset();
    toastError.mockReset();
  });

  it("re-lays the grid instantly and persists without a router.refresh", async () => {
    updateBoardView.mockResolvedValue({ ok: true, data: undefined });
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <CalendarBoard
          payload={twoDatePayload()}
          members={[]}
          selectedViewId={VIEW_ID}
        />
      </QueryClientProvider>,
    );

    // Grouped by the first date column → the dated item is on the grid.
    expect(screen.getByText("Dated Item")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: /date column/i }), {
      target: { value: DATE_COL_2 },
    });

    // Re-layout is synchronous: the item (no cell in the new column) drops off.
    expect(screen.queryByText("Dated Item")).not.toBeInTheDocument();
    expect(
      (
        screen.getByRole("combobox", {
          name: /date column/i,
        }) as HTMLSelectElement
      ).value,
    ).toBe(DATE_COL_2);

    expect(updateBoardView).toHaveBeenCalledWith({
      viewId: VIEW_ID,
      config: { date_column_id: DATE_COL_2 },
    });
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(toastError).not.toHaveBeenCalled());
  });

  it("reverts the override and surfaces an error when the persist fails", async () => {
    updateBoardView.mockResolvedValue({ ok: false, error: "nope" });
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <CalendarBoard
          payload={twoDatePayload()}
          members={[]}
          selectedViewId={VIEW_ID}
        />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByRole("combobox", { name: /date column/i }), {
      target: { value: DATE_COL_2 },
    });
    // Optimistically switched (item dropped off).
    expect(screen.queryByText("Dated Item")).not.toBeInTheDocument();

    // Failed persist reverts to the original date column and toasts.
    await waitFor(() =>
      expect(
        (
          screen.getByRole("combobox", {
            name: /date column/i,
          }) as HTMLSelectElement
        ).value,
      ).toBe(DATE_COL_ID),
    );
    expect(screen.getByText("Dated Item")).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(
      "Couldn't change the date column — your change was undone.",
      { description: "nope" },
    );
  });
});

describe("CalendarBoard (no date column)", () => {
  it("shows the empty state when no date column is present", () => {
    const qc = new QueryClient();
    const base = payloadFixture() as unknown as Record<string, unknown>;
    const payloadNoDate = { ...base, columns: [] } as never;
    render(
      <QueryClientProvider client={qc}>
        <CalendarBoard
          payload={payloadNoDate}
          members={[]}
          selectedViewId={VIEW_ID}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/add a date column/i)).toBeInTheDocument();
  });
});

describe("CalendarBoard view-only access", () => {
  function renderAs(access: "owner" | "viewer") {
    const qc = new QueryClient();
    return render(
      <QueryClientProvider client={qc}>
        <CalendarBoard
          payload={editablePayload()}
          members={[]}
          selectedViewId={VIEW_ID}
          access={access}
        />
      </QueryClientProvider>,
    );
  }

  beforeEach(() => {
    window.history.pushState({}, "", "/");
    setCell.mockReset();
    addItem.mockReset();
    updateBoardView.mockReset();
  });

  it("opens the item panel for a viewer instead of the quick-edit peek", () => {
    renderAs("viewer");
    fireEvent.click(screen.getByLabelText("Dated Item"));
    expect(screen.queryByRole("dialog", { name: /^edit /i })).toBeNull();
    expect(openItemParam()).toBe("i1");
  });

  it("gives a viewer no click-a-day-to-add target", () => {
    renderAs("viewer");
    expect(screen.queryByLabelText(/^Add item on /)).toBeNull();
    expect(addItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("tab", { name: /week/i }));
    expect(screen.queryByLabelText(/^Add item on /)).toBeNull();
  });

  it("does not make a viewer's event chips draggable", () => {
    renderAs("viewer");
    const chip = screen.getByLabelText("Dated Item");
    expect(chip).not.toHaveAttribute("aria-roledescription");
    expect(chip.className).not.toContain("cursor-grab");
    // Still reachable from the keyboard: Enter opens the item.
    expect(chip).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(chip, { key: "Enter" });
    expect(openItemParam()).toBe("i1");
  });

  it("keeps an editor's chips draggable, the peek and the day targets", () => {
    renderAs("owner");
    const chip = screen.getByLabelText("Dated Item");
    expect(chip).toHaveAttribute("aria-roledescription", "draggable");
    expect(screen.getAllByLabelText(/^Add item on /).length).toBeGreaterThan(0);
    fireEvent.click(chip);
    expect(
      screen.getByRole("dialog", { name: "Edit Dated Item" }),
    ).toBeInTheDocument();
  });
});

describe("CalendarBoard rescheduling", () => {
  // As in TimeTrackingCell, load react-day-picker outside the timed gestures.
  beforeAll(async () => {
    await import("@/components/ui/calendar");
  }, 60_000);
  afterEach(() => vi.restoreAllMocks());

  function touchLayout() {
    const query = window.matchMedia("(pointer: coarse)");
    vi.spyOn(window, "matchMedia").mockImplementation((media) => ({
      ...query,
      matches: media === "(pointer: coarse)",
    }));
  }

  it.each(["Month", "Week", "Agenda"])(
    "lets a touch editor move an event from %s even without status or percent",
    async (mode) => {
      touchLayout();
      renderCalendar("2026-06-12");
      fireEvent.click(screen.getByRole("tab", { name: mode }));
      fireEvent.click(screen.getAllByText("Dated Item")[0]);
      fireEvent.click(screen.getByRole("button", { name: "Reschedule" }));
      const picker = await screen.findByRole("grid");
      fireEvent.click(within(picker).getByText("15"));
      expect(setCell).toHaveBeenCalledExactlyOnceWith({
        itemId: "i1",
        columnId: DATE_COL_ID,
        value: { date: "2026-06-15", end: "2026-06-17" },
      });
      expect(addItem).not.toHaveBeenCalled();
    },
  );

  it("does not offer rescheduling to a touch viewer", () => {
    touchLayout();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CalendarBoard
          payload={payloadFixture()}
          selectedViewId={VIEW_ID}
          access="viewer"
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByLabelText("Dated Item"));
    expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
    expect(screen.queryByLabelText(/^Add item on /)).toBeNull();
    expect(setCell).not.toHaveBeenCalled();
  });

  it.each(["Month", "Week"])(
    "drops onto an actual %s date, preserving the grabbed day within a span",
    async (mode) => {
      renderCalendar("2026-06-12");
      fireEvent.click(screen.getByRole("tab", { name: mode }));
      // Start over the middle of a Wed–Fri bar (Thu), move exactly one day
      // right to Fri. Use dnd-kit's real measurement and collision pipeline.
      const chip = screen.getByLabelText("Dated Item");
      const day = screen.getByLabelText("Add item on 2026-06-12");
      vi.spyOn(chip, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 10, 300, 44),
      );
      vi.spyOn(day, "getBoundingClientRect").mockReturnValue(
        new DOMRect(200, 0, 100, 100),
      );
      fireEvent(
        chip,
        Object.assign(
          new MouseEvent("pointerdown", {
            bubbles: true,
            clientX: 150,
            clientY: 25,
          }),
          { isPrimary: true, pointerType: "mouse" },
        ),
      );
      fireEvent.pointerMove(document, { clientX: 170, clientY: 25 });
      fireEvent.pointerMove(document, { clientX: 250, clientY: 25 });
      fireEvent.pointerUp(document, { clientX: 250, clientY: 25 });
      await waitFor(() =>
        expect(setCell).toHaveBeenCalledExactlyOnceWith({
          itemId: "i1",
          columnId: DATE_COL_ID,
          value: { date: "2026-06-11", end: "2026-06-13" },
        }),
      );
      expect(addItem).not.toHaveBeenCalled();
    },
  );

  it.each(["swipe", "cancel", "second finger", "hold"])(
    "handles a touch %s without accidental writes",
    (gesture) => {
      vi.useFakeTimers();
      try {
        touchLayout();
        renderCalendar();
        const chip = screen.getByLabelText("Dated Item");
        const day = screen.getByLabelText("Add item on 2026-06-11");
        vi.spyOn(chip, "getBoundingClientRect").mockReturnValue(
          new DOMRect(0, 10, 100, 44),
        );
        vi.spyOn(day, "getBoundingClientRect").mockReturnValue(
          new DOMRect(100, 0, 100, 100),
        );
        const contact = (x: number) => ({
          identifier: 1,
          clientX: x,
          clientY: 25,
        });
        function start() {
          fireEvent(
            chip,
            Object.assign(
              new MouseEvent("pointerdown", {
                bubbles: true,
                clientX: 50,
                clientY: 25,
              }),
              { pointerType: "touch", isPrimary: true },
            ),
          );
          fireEvent.touchStart(chip, { touches: [contact(50)] });
        }
        start();
        if (gesture === "swipe") {
          fireEvent.pointerMove(document, { clientX: 61, clientY: 25 });
          fireEvent.touchMove(chip, { touches: [contact(61)] });
        }
        act(() => vi.advanceTimersByTime(199));
        expect(chip).not.toHaveAttribute("aria-pressed", "true");
        act(() => vi.advanceTimersByTime(1));
        if (gesture !== "swipe")
          expect(chip).toHaveAttribute("aria-pressed", "true");
        if (gesture === "second finger") {
          fireEvent.touchStart(document, {
            touches: [contact(50), { ...contact(150), identifier: 2 }],
          });
        }
        fireEvent.touchMove(chip, { touches: [contact(150)] });
        if (gesture === "cancel") fireEvent.touchCancel(chip);
        fireEvent.touchEnd(chip, { changedTouches: [contact(150)] });
        fireEvent.pointerUp(document, { clientX: 150, clientY: 25 });
        if (gesture !== "hold") {
          expect(setCell).not.toHaveBeenCalled();
          return;
        }
        expect(setCell).toHaveBeenCalledExactlyOnceWith({
          itemId: "i1",
          columnId: DATE_COL_ID,
          value: { date: "2026-06-11", end: "2026-06-11" },
        });
      } finally {
        vi.useRealTimers();
      }
    },
  );
});
