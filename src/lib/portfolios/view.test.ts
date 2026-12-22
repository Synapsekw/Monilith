import { describe, expect, it } from "vitest";
import { portfolioRow as row } from "./fixtures";
import {
  boardHealth,
  healthDiffers,
  isPastEnd,
  searchPortfolios,
  sortBoards,
  sortPortfolios,
  summarize,
  totalsAcross,
  worstBoard,
  type PortfolioListEntry,
} from "./view";

const TODAY = "2026-12-22";
const entry = (
  id: string,
  rows: PortfolioListEntry["rows"],
  name = id,
): PortfolioListEntry => ({
  id,
  orgId: "o1",
  name,
  description: null,
  canEdit: true,
  rows,
});

describe("board health", () => {
  it("reads a finished board as done, unless someone set it by hand", () => {
    const finished = row({ totalItems: 4, doneItems: 4 });
    expect(boardHealth(finished)).toBe("done");
    expect(boardHealth({ ...finished, healthOverride: "at_risk" })).toBe(
      "at_risk",
    );
    // 199 of 200 rounds to 100% but is not finished.
    expect(boardHealth(row({ totalItems: 200, doneItems: 199 }))).toBe(
      "on_track",
    );
  });

  it("says when a hand-set health disagrees with pace", () => {
    expect(healthDiffers(row({ healthOverride: "off_track" }))).toBe(true);
    expect(healthDiffers(row({ healthOverride: "on_track" }))).toBe(false);
    expect(healthDiffers(row())).toBe(false);
  });

  it("is past its end only after that day, and never once finished", () => {
    expect(isPastEnd(row({ timelineEnd: TODAY }), TODAY)).toBe(false);
    expect(isPastEnd(row({ timelineEnd: "2026-12-21" }), TODAY)).toBe(true);
    expect(
      isPastEnd(row({ timelineEnd: "2026-12-21", doneItems: 10 }), TODAY),
    ).toBe(false);
  });
});

describe("summarize", () => {
  it("leaves boards without a done rule out of the percentage and counts them", () => {
    const t = summarize([
      row({ id: "a", totalItems: 10, doneItems: 5, budget: 100 }),
      row({ id: "b", totalItems: 90, doneItems: 0, doneColumnId: null }),
    ]);
    expect(t.progress).toBe(0.5);
    expect(t.unmapped).toBe(1);
    expect(t.allItems).toBe(100);
    expect(t.budget).toBe(100);
    expect(t.budgeted).toBe(1);
  });

  it("spans the earliest start to the latest end", () => {
    const t = summarize([
      row({ timelineStart: "2026-03-01", timelineEnd: "2026-04-01" }),
      row({ timelineStart: "2026-02-01", timelineEnd: null }),
    ]);
    expect([t.start, t.end]).toEqual(["2026-02-01", "2026-04-01"]);
  });

  it("has no progress without boards", () => {
    expect(summarize([]).progress).toBeNull();
  });
});

describe("totalsAcross", () => {
  it("counts a shared board once, with its worse health, and adds budgets", () => {
    const shared = { boardId: "s", name: "Shared" };
    const t = totalsAcross(
      [
        entry("p1", [
          row({ ...shared, id: "1", overdueItems: 3, budget: 10 }),
          row({ id: "2" }),
        ]),
        entry("p2", [
          row({
            ...shared,
            id: "3",
            overdueItems: 5,
            budget: 20,
            healthOverride: "off_track",
            timelineEnd: "2026-12-01",
          }),
        ]),
      ],
      TODAY,
    );
    expect(t.boards).toBe(2);
    expect(t.placements).toBe(3);
    expect(t.mix).toEqual({ done: 0, on_track: 1, at_risk: 0, off_track: 1 });
    expect(t.overdue).toBe(5);
    expect(t.overdueBoards).toBe(1);
    expect(t.pastEnd).toEqual(["Shared"]);
    expect(t.budget).toBe(30);
  });
});

describe("order and search", () => {
  const late = row({ id: "late", name: "Late", healthOverride: "off_track" });
  const fine = row({ id: "fine", name: "Fine", priority: "critical" });
  const blank = row({ id: "blank", name: "Blank", autoHealth: null });

  it("puts the worst board first and boards without data last", () => {
    expect(sortBoards([blank, fine, late], "health").map((r) => r.id)).toEqual([
      "late",
      "fine",
      "blank",
    ]);
    expect(
      sortBoards([late, blank, fine], "priority").map((r) => r.id),
    ).toEqual(["fine", "blank", "late"]);
  });

  it("names a board on the card only when it needs attention", () => {
    expect(worstBoard([fine, late])?.id).toBe("late");
    expect(worstBoard([fine, blank])).toBeNull();
    expect(worstBoard([])).toBeNull();
  });

  it("sorts portfolios worst first, then by name", () => {
    const list = [entry("b", [fine]), entry("a", [fine]), entry("z", [late])];
    expect(sortPortfolios(list, "attention").map((p) => p.id)).toEqual([
      "z",
      "a",
      "b",
    ]);
    expect(sortPortfolios(list, "name").map((p) => p.id)).toEqual([
      "a",
      "b",
      "z",
    ]);
  });

  it("finds a portfolio by its name or a board's, never by a hidden board", () => {
    const list = [
      entry("p1", [late], "Launch"),
      entry("p2", [row({ name: "(no access)", readable: false })], "Hiring"),
    ];
    expect(searchPortfolios(list, " lat").map((p) => p.id)).toEqual(["p1"]);
    expect(searchPortfolios(list, "HIR").map((p) => p.id)).toEqual(["p2"]);
    expect(searchPortfolios(list, "access")).toEqual([]);
  });
});
