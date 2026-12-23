import { describe, expect, it } from "vitest";
import { workPageWire } from "./fixtures";
import {
  DEFAULT_VIEW,
  isFiltered,
  parseWorkPage,
  parseWorkView,
  workViewParams,
  type WorkView,
} from "./view";

const BOARD = "11111111-1111-4111-8111-111111111111";
const read = (p: Record<string, string>) => parseWorkView((k) => p[k]);

describe("work view in the URL", () => {
  it("is the default when nothing is set", () => {
    expect(read({})).toEqual(DEFAULT_VIEW);
    expect(Object.values(workViewParams(DEFAULT_VIEW))).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it.each<WorkView>([
    { q: "a&b", due: "supporting", board: BOARD, status: "", group: "status" },
    { q: "", due: "none", board: null, status: "In review", group: "board" },
  ])("survives a round trip: %j", (view) => {
    const params = Object.fromEntries(
      Object.entries(workViewParams(view)).filter(([, v]) => v !== null),
    ) as Record<string, string>;
    expect(read(params)).toEqual(view);
  });

  it("falls back field by field on values it cannot use", () => {
    expect(
      read({
        q: "x".repeat(500),
        due: "yesterday",
        board: "1 or 1=1",
        status: "Stuck",
        group: "owner",
      }),
    ).toEqual({ ...DEFAULT_VIEW, q: "x".repeat(200), status: "Stuck" });
  });

  it("does not count grouping as a filter", () => {
    expect(isFiltered({ ...DEFAULT_VIEW, group: "board" })).toBe(false);
    expect(isFiltered({ ...DEFAULT_VIEW, status: "" })).toBe(true);
  });
});

describe("parseWorkPage", () => {
  it("names date groups and items without a status in words", () => {
    const page = parseWorkPage(workPageWire(), "2026-12-22");
    expect(page?.groups).toEqual([
      { key: "overdue", label: "Overdue", total: 1 },
    ]);
    expect(page?.rows[0]).toMatchObject({
      status: null,
      isSubItem: true,
      parentName: "Release",
    });
    expect(
      parseWorkPage(
        {
          ...workPageWire(),
          groups: [{ key: "status:", label: null, total: 1 }],
        },
        "2026-12-22",
      )?.groups[0].label,
    ).toBe("No status");
  });

  it("loses one board's status menu, not the page, to a malformed option", () => {
    const wire = workPageWire();
    const page = parseWorkPage(
      { ...wire, boards: { b1: { ...wire.boards.b1, options: [{ id: 3 }] } } },
      "2026-12-22",
    );
    expect(page?.boards.b1.options).toEqual([]);
    expect(page?.rows).toHaveLength(1);
  });

  it("is null for anything else", () => {
    expect(parseWorkPage(null, "2026-12-22")).toBeNull();
    expect(parseWorkPage({ rows: "x" }, "2026-12-22")).toBeNull();
  });
});
