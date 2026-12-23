import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HealthMixBar } from "./HealthMixBar";
import { PaceBar } from "./PaceBar";
import { PersonAvatar } from "./PersonAvatar";
import { PlanningTabs, planningPanelProps } from "./PlanningTabs";
import { PlanningTimeline, type TimelineRow } from "./PlanningTimeline";

const TODAY = "2026-01-06";

describe("PaceBar", () => {
  const bar = (p: number | null, start: string | null, end: string | null) =>
    render(<PaceBar progress={p} start={start} end={end} today={TODAY} />);

  it("fills to progress and marks where it should be", () => {
    bar(0.3, "2026-01-01", "2026-01-11");
    expect(
      screen.getByRole("img", { name: "30% done, 50% of the time used" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("pace-fill")).toHaveStyle({ width: "30%" });
    expect(screen.getByTestId("pace-notch").style.left).toContain("50%");
  });
  it("has no notch without dates or once complete", () => {
    const { unmount } = bar(0.3, null, null);
    expect(screen.queryByTestId("pace-notch")).toBeNull();
    unmount();
    bar(1, "2026-01-01", "2026-01-11");
    expect(screen.queryByTestId("pace-notch")).toBeNull();
  });
  it("draws no fill for missing or zero progress", () => {
    const { unmount } = bar(null, null, null);
    expect(
      screen.getByRole("img", { name: "No progress recorded" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("pace-fill")).toBeNull();
    unmount();
    bar(0, null, null);
    expect(screen.queryByTestId("pace-fill")).toBeNull();
  });
});

describe("HealthMixBar", () => {
  it("writes the counts, and skips empty segments", () => {
    render(
      <HealthMixBar
        legend
        mix={{ done: 1, on_track: 3, at_risk: 0, off_track: 0 }}
      />,
    );
    expect(
      screen.getByRole("img", {
        name: "1 done, 3 on track, 0 at risk, 0 off track",
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("mix-on_track")).toHaveStyle({ width: "75%" });
    expect(screen.queryByTestId("mix-at_risk")).toBeNull();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      ["1 done", "3 on track"],
    );
  });
});

describe("PlanningTabs", () => {
  function Harness() {
    const [tab, setTab] = useState<"list" | "timeline" | "more">("list");
    return (
      <>
        <PlanningTabs
          label="Views"
          panelId="panel"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "list", label: "List", count: 4 },
            { id: "timeline", label: "Timeline" },
            { id: "more", label: "More" },
          ]}
        />
        <div {...planningPanelProps("panel", tab)}>{tab}</div>
      </>
    );
  }
  it("moves with arrows, wraps, and has one tab stop", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.tab();
    expect(screen.getByRole("tab", { name: /List/ })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    const timeline = screen.getByRole("tab", { name: "Timeline" });
    expect(timeline).toHaveFocus();
    expect(timeline).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("tabpanel", { name: "Timeline" }),
    ).toHaveTextContent("timeline");
    await user.keyboard("{End}{ArrowRight}");
    expect(screen.getByRole("tab", { name: /List/ })).toHaveFocus();
    expect(
      screen
        .getAllByRole("tab")
        .filter((t) => t.getAttribute("tabindex") === "0"),
    ).toHaveLength(1);
  });
});

describe("PlanningTimeline", () => {
  const row = (over: Partial<TimelineRow>): TimelineRow => ({
    id: "a",
    name: "Launch",
    sub: "Mia",
    start: "2026-01-01",
    end: "2026-01-31",
    progress: 0.4,
    health: "at_risk",
    ...over,
  });
  it("draws dated rows in words and lists the rest", async () => {
    const onOpen = vi.fn();
    render(
      <PlanningTimeline
        heading="Goal"
        today={TODAY}
        onOpen={onOpen}
        rows={[
          row({}),
          row({ id: "b", name: "Hiring", end: null }),
          row({ id: "c", name: "Reversed", end: "2025-12-01" }),
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(
      within(items[0]!).getByRole("img", {
        name: "Jan 1 to Jan 31, 40% done, at risk",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/a date is missing or reversed/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Hiring" }));
    expect(onOpen).toHaveBeenCalledWith("b");
  });
  it("says so when nothing has dates", () => {
    render(
      <PlanningTimeline
        heading="Goal"
        today={TODAY}
        onOpen={() => {}}
        rows={[row({ start: null })]}
      />,
    );
    expect(screen.getByText("No dates to draw")).toBeInTheDocument();
  });
});

it("PersonAvatar names the person, once", () => {
  const person = { fullName: "Mia Lind Berg", email: null, avatarUrl: null };
  const { rerender } = render(<PersonAvatar person={person} />);
  expect(screen.getByRole("img", { name: "Mia Lind Berg" })).toHaveTextContent(
    "ML",
  );
  rerender(<PersonAvatar person={person} named />);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText("Mia Lind Berg")).toBeInTheDocument();
});
