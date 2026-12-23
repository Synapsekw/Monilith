import { describe, it, expect } from "vitest";
import {
  recipeCompletedSetsPercent,
  recipeItemCreatedAssignPerson,
  recipePercentSetsCompleted,
  recipeRoleColumns,
  recipeStatusChangedWebhook,
} from "@/components/boards/automations/recipes";
import { createAutomationSchema } from "@/lib/validations/automations";

const BOARD = "00000000-0000-4000-8000-00000000000b";
const STATUS_COL = "00000000-0000-4000-8000-000000000001";
const PERCENT_COL = "00000000-0000-4000-8000-000000000002";
const DONE_OPT = "done-opt";

it("builds the completed -> 100% draft and round-trips the create schema", () => {
  const d = recipeCompletedSetsPercent(STATUS_COL, DONE_OPT, PERCENT_COL);
  expect(d).toEqual({
    name: "Completed sets 100%",
    trigger: {
      type: "status_changed",
      columnId: STATUS_COL,
      toOptionId: DONE_OPT,
    },
    actions: [{ type: "set_percent", columnId: PERCENT_COL, percent: 100 }],
  });
  expect(
    createAutomationSchema.safeParse({ boardId: BOARD, ...d }).success,
  ).toBe(true);
});

it("builds the 100% -> completed draft and round-trips the create schema", () => {
  const d = recipePercentSetsCompleted(PERCENT_COL, STATUS_COL, DONE_OPT);
  expect(d).toEqual({
    name: "100% sets Completed",
    trigger: { type: "percent_reached", columnId: PERCENT_COL, percent: 100 },
    actions: [{ type: "set_option", columnId: STATUS_COL, optionId: DONE_OPT }],
  });
  expect(
    createAutomationSchema.safeParse({ boardId: BOARD, ...d }).success,
  ).toBe(true);
});

it("builds an item_created → assign_person draft", () => {
  expect(recipeItemCreatedAssignPerson("col-1", "user-1")).toEqual({
    trigger: { type: "item_created" },
    actions: [{ type: "assign_person", columnId: "col-1", userId: "user-1" }],
  });
});

it("builds a status-changed -> webhook draft", () => {
  const d = recipeStatusChangedWebhook(
    "col-1",
    null,
    "https://hooks.example.com/x",
  );
  expect(d).toEqual({
    trigger: { type: "status_changed", columnId: "col-1", toOptionId: null },
    actions: [{ type: "call_webhook", url: "https://hooks.example.com/x" }],
  });
});

describe("recipeRoleColumns", () => {
  const c = (id: string, name: string, kind: string, created_at: string) => ({
    id,
    name,
    kind,
    position: 0,
    settings: {},
    created_at,
  });
  const support = c("sup", "Support", "people", "2026-01-01T00:00:00Z");
  const owner = c("own", "Owner", "people", "2026-01-02T00:00:00Z");
  const start = c("start", "Start", "date", "2026-01-01T00:00:00Z");
  const due = c("due", "Due", "date", "2026-01-02T00:00:00Z");

  it("uses the board's owner and due columns, not the first ones", () => {
    expect(recipeRoleColumns([support, owner, start, due], null)).toEqual({
      ownerColumnId: "own",
      dueColumnId: "due",
    });
    expect(
      recipeRoleColumns([support, owner, start, due], {
        work_owner_column_id: "sup",
      }).ownerColumnId,
    ).toBe("sup");
  });

  it("falls back to the first column of the kind", () => {
    expect(recipeRoleColumns([support], null)).toEqual({
      ownerColumnId: "sup",
      dueColumnId: undefined,
    });
  });
});
