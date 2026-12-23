import { describe, expect, it } from "vitest";
import { goalNode as g } from "./fixtures";
import {
  countDescendants,
  goalReadout,
  isDueSoon,
  matchGoals,
  pruneGoals,
  sortGoals,
  statusDisagrees,
  type GoalFilters,
} from "./view";

const TODAY = "2026-12-22";
const none: GoalFilters = { q: "", status: "all", owner: "", quick: null };
const tree = [
  g({
    id: "a",
    name: "Launch",
    children: [
      g({
        id: "b",
        name: "Portal",
        children: [g({ id: "c", name: "Billing", status: "off_track" })],
      }),
      g({ id: "d", name: "Website" }),
    ],
  }),
  g({ id: "e", name: "Hiring", ownerId: "u2" }),
];

describe("matching", () => {
  it("keeps every ancestor of a match and drops siblings", () => {
    const hit = matchGoals(tree, { ...none, q: "bill" }, TODAY);
    expect([...hit]).toEqual(["c"]);
    const kept = pruneGoals(tree, hit);
    expect(kept.map((x) => x.id)).toEqual(["a"]);
    expect(kept[0]!.children.map((x) => x.id)).toEqual(["b"]);
    expect(kept[0]!.children[0]!.children.map((x) => x.id)).toEqual(["c"]);
  });
  it("combines filters", () => {
    expect([...matchGoals(tree, { ...none, owner: "u2" }, TODAY)]).toEqual([
      "e",
    ]);
    expect(
      matchGoals(tree, { ...none, owner: "u2", status: "off_track" }, TODAY)
        .size,
    ).toBe(0);
    expect([
      ...matchGoals(tree, { ...none, quick: "attention" }, TODAY),
    ]).toEqual(["c"]);
  });
});

it("counts sub-goals at every level", () => {
  expect(countDescendants(tree[0]!)).toBe(3);
  expect(countDescendants(tree[1]!)).toBe(0);
});

it("due soon covers today to 30 days, open goals only", () => {
  expect(isDueSoon(g({ dueDate: TODAY }), TODAY)).toBe(true);
  expect(isDueSoon(g({ dueDate: "2027-01-21" }), TODAY)).toBe(true);
  expect(isDueSoon(g({ dueDate: "2027-01-22" }), TODAY)).toBe(false);
  expect(isDueSoon(g({ dueDate: "2026-12-21" }), TODAY)).toBe(false);
  expect(isDueSoon(g({ dueDate: TODAY, status: "done" }), TODAY)).toBe(false);
});

it("asks for a status review only for open, unfinished goals", () => {
  expect(statusDisagrees(g({ autoHealth: "at_risk" }))).toBe(true);
  expect(statusDisagrees(g({ autoHealth: "on_track" }))).toBe(false);
  expect(statusDisagrees(g({ autoHealth: null }))).toBe(false);
  expect(statusDisagrees(g({ status: "done", autoHealth: "at_risk" }))).toBe(
    false,
  );
  expect(
    statusDisagrees(
      g({ status: "at_risk", autoHealth: "on_track", progress: 1 }),
    ),
  ).toBe(false);
});

it("sorts worst first, then by date, undated last, at every level", () => {
  const out = sortGoals(
    [
      g({ id: "ok" }),
      g({ id: "risk-late", status: "at_risk", dueDate: "2027-02-01" }),
      g({ id: "risk-none", status: "at_risk" }),
      g({ id: "risk-soon", status: "at_risk", dueDate: "2027-01-01" }),
      g({
        id: "off",
        status: "off_track",
        children: [g({ id: "k1" }), g({ id: "k2", status: "off_track" })],
      }),
    ],
    "attention",
  );
  expect(out.map((x) => x.id)).toEqual([
    "off",
    "risk-soon",
    "risk-late",
    "risk-none",
    "ok",
  ]);
  expect(out[0]!.children.map((x) => x.id)).toEqual(["k2", "k1"]);
});

it("reads a falling target as now and target", () => {
  const n = (over: object) =>
    goalReadout(g({ progressMode: "manual_number", ...over }), 0);
  expect(n({ startValue: 0, currentValue: 12, targetValue: 20 })).toBe(
    "12 of 20",
  );
  expect(
    n({ startValue: 9, currentValue: 5, targetValue: 4, unit: "hours" }),
  ).toBe("Now 5, target 4 hours");
  expect(n({ targetValue: null })).toBe("No target set");
});
