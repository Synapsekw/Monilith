import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { goalNode as g } from "@/lib/goals/fixtures";
import type { GoalNode } from "@/lib/goals/types";
import { GoalsView } from "./GoalsView";

vi.mock("@/lib/goals/actions", () => ({
  createGoal: vi.fn(),
  updateGoal: vi.fn(),
  deleteGoal: vi.fn(),
  setGoalLinks: vi.fn(),
  getStatusColumnsForBoard: vi.fn(),
}));
vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/test/url-search-params"))
    .useUrlSearchParams,
}));

const mia = {
  userId: "u1",
  fullName: "Mia Lind",
  email: null,
  avatarUrl: null,
};
const tree: GoalNode[] = [
  g({
    id: "launch",
    name: "Launch portal",
    progressMode: "auto_subgoals",
    owner: mia,
    startDate: "2026-12-01",
    dueDate: "2027-01-10",
    progress: 0.2,
    autoHealth: "at_risk",
    children: [
      g({ id: "billing", name: "Billing", status: "off_track", owner: mia }),
      g({ id: "docs", name: "Docs", owner: mia }),
    ],
  }),
  g({ id: "hiring", name: "Hiring", status: "done", progress: 1, owner: mia }),
];

function show(goals: GoalNode[], orgNames = { o1: "Acme", o2: "Globex" }) {
  return render(
    <GoalsView
      tree={goals}
      members={[mia]}
      boards={[]}
      adminOrgIds={[]}
      links={{}}
      today="2026-12-22"
      currentUserId="u1"
      activeOrgId="o1"
      orgNames={orgNames}
    />,
  );
}
const rows = () =>
  screen
    .queryAllByTestId(/^goal-row-/)
    .map((r) => r.dataset.testid!.replace("goal-row-", ""));

beforeEach(() => window.history.replaceState(null, "", "/goals"));

describe("GoalsView", () => {
  it("offers one New goal button and no furniture when there are none", () => {
    const { container } = show([]);
    expect(container.querySelector("svg[data-mood]")).not.toBeNull();
    expect(screen.getByText("Your goals will appear here")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("hides cards and filters below three goals, even with a filter in the URL", () => {
    window.history.replaceState(null, "", "/goals?status=done");
    show([g({ id: "a", name: "Only one" })]);
    expect(screen.queryByTestId("kpi-card")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(rows()).toEqual(["a"]);
  });

  it("shows progress, pace, due date and a disagreeing status in words", () => {
    show(tree);
    const row = within(screen.getByTestId("goal-row-launch"));
    expect(row.getByText("33 points behind pace")).toBeInTheDocument();
    expect(row.getByText("Jan 10, 2027")).toBeInTheDocument();
    expect(row.getByText("in 19 days")).toBeInTheDocument();
    expect(row.getByText("Pace says at risk")).toBeInTheDocument();
  });

  it("filters from a summary card, keeps the parent dimmed, and clears", async () => {
    show(tree);
    const card = screen.getByRole("button", {
      name: "Show only goals that need attention",
    });
    await userEvent.click(card);
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(window.location.search).toBe("?show=attention");
    expect(rows()).toEqual(["launch", "billing"]);
    expect(screen.getByTestId("goal-row-launch").dataset.dimmed).toBe("true");
    // Filtered out of view, but still part of the average.
    expect(screen.getByText("Average of 2 sub-goals")).toBeInTheDocument();
    expect(screen.getByTestId("goal-row-billing").dataset.dimmed).toBe(
      undefined,
    );
    await userEvent.click(card);
    expect(rows()).toHaveLength(4);
  });

  it("a status chip releases the summary card", async () => {
    window.history.replaceState(null, "", "/goals?show=attention");
    show(tree);
    await userEvent.click(screen.getByRole("button", { name: /^Done/ }));
    expect(window.location.search).toBe("?status=done");
    expect(rows()).toEqual(["hiring"]);
  });

  it("searches at once, writes the URL later, and recovers from no match", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show(tree);
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("No goals match")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(400));
    expect(window.location.search).toBe("?q=zzz");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(window.location.search).toBe("");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(rows()).toHaveLength(4);
    vi.useRealTimers();
  });

  it("folds sub-goals, but shows a match inside a folded goal", async () => {
    show(tree);
    await userEvent.click(
      screen.getByRole("button", { name: "Hide sub-goals of Launch portal" }),
    );
    expect(rows()).toEqual(["launch", "hiring"]);
    expect(screen.getByText(/2 sub-goals hidden/)).toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox"), "bill");
    expect(rows()).toEqual(["launch", "billing"]);
  });

  it("keeps the tab and the open goal in the URL", async () => {
    show(tree);
    await userEvent.click(screen.getByRole("tab", { name: "Timeline" }));
    expect(window.location.search).toBe("?view=timeline");
    expect(screen.getByRole("tabpanel", { name: "Timeline" })).toBeVisible();
    expect(
      screen.getByText(/a date is missing or reversed/),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Launch portal" }),
    );
    expect(window.location.search).toBe("?view=timeline&goal=launch");
    expect(
      screen.getByRole("dialog", { name: "Launch portal" }),
    ).toBeInTheDocument();
  });

  it("names the organisation only when goals come from more than one", () => {
    const { unmount } = show(tree);
    expect(screen.queryByText(/Acme/)).toBeNull();
    unmount();
    show([...tree, g({ id: "x", name: "Other", orgId: "o2" })]);
    expect(
      within(screen.getByTestId("goal-row-x")).getByText(/Globex/),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("goal-row-hiring")).getByText(/Acme/),
    ).toBeInTheDocument();
  });
});
