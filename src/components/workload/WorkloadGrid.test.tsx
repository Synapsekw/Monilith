import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkloadGrid } from "./WorkloadGrid";
import type {
  MemberCapacity,
  OrgWorkloadDefaults,
  WorkloadActualRow,
  WorkloadBoard,
  WorkloadMember,
  WorkloadRawRow,
  WorkloadWorkspace,
} from "@/lib/workload/types";

// Mutable search-param string the mocked useSearchParams reads from.
let searchParamsString = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsString),
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

const H = 3600;

const members: WorkloadMember[] = [
  { userId: "u1", fullName: "Ann", email: null, avatarUrl: null },
];
const caps: MemberCapacity[] = [
  {
    userId: "u1",
    hoursPerDay: 8,
    workingDays: [1, 2, 3, 4, 5],
    customized: true,
  },
];
const defaults: OrgWorkloadDefaults = {
  hoursPerDay: 8,
  perItemHours: 4,
  workingDays: [1, 2, 3, 4, 5],
};
const boards: WorkloadBoard[] = [
  { id: "b1", name: "Board One", workspaceId: "w1" },
  { id: "b2", name: "Board Two", workspaceId: "w2" },
];
const workspaces: WorkloadWorkspace[] = [
  { id: "w1", name: "Alpha" },
  { id: "w2", name: "Beta" },
];

// One 8h item on each board, both assigned to u1, on a working day in-window.
const rawRows: WorkloadRawRow[] = [
  {
    itemId: "i1",
    boardId: "b1",
    itemName: "On b1",
    userId: "u1",
    startDate: "2026-06-15",
    endDate: "2026-06-15",
    estimateSecs: 8 * H,
  },
  {
    itemId: "i2",
    boardId: "b2",
    itemName: "On b2",
    userId: "u1",
    startDate: "2026-06-15",
    endDate: "2026-06-15",
    estimateSecs: 8 * H,
  },
];

function renderGrid(props?: { actuals?: WorkloadActualRow[] }) {
  return render(
    <WorkloadGrid
      rawRows={rawRows}
      actuals={props?.actuals ?? []}
      members={members}
      capacities={caps}
      defaults={defaults}
      boards={boards}
      workspaces={workspaces}
      today="2026-06-17"
      weeksBack={4}
      weeksFwd={4}
      weekStartsOn={1}
      currentUserId="u1"
      isOrgAdmin={false}
    />,
  );
}

describe("WorkloadGrid filtering (v2)", () => {
  beforeEach(() => {
    searchParamsString = "";
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("can focus the weekly scroller and open the complete working-day editor", async () => {
    renderGrid();
    const region = screen.getByRole("region", { name: "Weekly workload" });
    region.focus();
    expect(region).toHaveFocus();
    await userEvent.click(
      screen.getByRole("button", { name: "Edit capacity for Ann" }),
    );
    expect(screen.getByRole("button", { name: "Su" })).toHaveClass(
      "pointer-coarse:size-11",
    );
  });

  it("retains touch-sized options when the filter list scrolls", async () => {
    renderGrid();
    for (const name of ["Planned", "Both", "Total load", "Filter by board"]) {
      expect(screen.getByRole("button", { name })).toHaveClass(
        "pointer-coarse:min-h-11",
      );
    }
    await userEvent.click(
      screen.getByRole("button", { name: "Filter by board" }),
    );
    for (const option of screen.getAllByRole("option")) {
      expect(option).toHaveClass("pointer-coarse:min-h-11");
    }
  });

  it("with no board filter, a member's total sums effort across all boards", () => {
    renderGrid();
    // 8h on b1 + 8h on b2 = 16h total for Ann
    expect(screen.getByText("16h")).toBeInTheDocument();
  });

  it("with board=b1, only that board's effort is counted (client recompute)", () => {
    searchParamsString = "board=b1";
    renderGrid();
    expect(screen.getByText("8h")).toBeInTheDocument();
    expect(screen.queryByText("16h")).not.toBeInTheDocument();
  });

  it("clicking a board option pushes ?board= via the History API (0 refetch)", async () => {
    const pushSpy = vi.spyOn(window.history, "pushState");
    renderGrid();
    await userEvent.click(
      screen.getByRole("button", { name: /filter by board/i }),
    );
    await userEvent.click(screen.getByRole("option", { name: /board one/i }));
    expect(pushSpy).toHaveBeenCalled();
    const url = new URL(pushSpy.mock.calls.at(-1)![2] as string, "http://x");
    expect(url.searchParams.get("board")).toBe("b1");
  });
});

describe("WorkloadGrid metric overlay (v2)", () => {
  beforeEach(() => {
    searchParamsString = "";
  });

  it("metric=actual surfaces logged actuals in the cells", () => {
    searchParamsString = "metric=actual";
    renderGrid({
      actuals: [
        { userId: "u1", boardId: "b1", day: "2026-06-15", secs: 5 * H },
      ],
    });
    // The actual-metric row total for Ann should reflect 5h logged.
    const cells = screen.getAllByTestId("capacity-cell");
    const hasActual = cells.some(
      (c) => c.getAttribute("data-metric") === "actual",
    );
    expect(hasActual).toBe(true);
    expect(screen.getByText("5h")).toBeInTheDocument();
  });

  it("metric=variance renders variance cells with a signed delta", () => {
    searchParamsString = "metric=variance";
    renderGrid({
      actuals: [
        // 12h logged on b1 vs 8h planned on b1 ⇒ +4h variance that week.
        { userId: "u1", boardId: "b1", day: "2026-06-15", secs: 12 * H },
      ],
    });
    const cells = screen.getAllByTestId("capacity-cell");
    expect(
      cells.some((c) => c.getAttribute("data-metric") === "variance"),
    ).toBe(true);
    // The week-of-Jun-15 cell: 12h actual − 16h planned (8h b1 + 8h b2) = −4h.
    expect(screen.getByText("-4h")).toBeInTheDocument();
  });
});

describe("WorkloadGrid per-day drill-down (v3)", () => {
  beforeEach(() => {
    searchParamsString = "";
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens a per-day actuals popover when a cell with logged time is clicked", async () => {
    searchParamsString = "metric=actual";
    renderGrid({
      actuals: [
        { userId: "u1", boardId: "b1", day: "2026-06-15", secs: 3 * H }, // Mon
        { userId: "u1", boardId: "b1", day: "2026-06-17", secs: 2 * H }, // Wed
      ],
    });
    const trigger = screen.getByRole("button", {
      name: /show daily actuals for ann, week of jun 15/i,
    });
    expect(trigger).toHaveClass("pointer-coarse:min-h-11");
    await userEvent.click(trigger);
    // Popover lists each in-week day with its hours.
    expect(screen.getByText(/Mon/)).toBeInTheDocument();
    expect(screen.getByText(/Wed/)).toBeInTheDocument();
    expect(screen.getByText("3h")).toBeInTheDocument();
    expect(screen.getByText("2h")).toBeInTheDocument();
  });
});
