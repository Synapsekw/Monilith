import { beforeEach, describe, expect, it, vi } from "vitest";
import { capabilityFor } from "@/lib/mcp/tools/descriptor";
import { assistantDescriptors, findDescriptor } from "./catalog";

const getBoardAccessCore = vi.fn();
const getReportCore = vi.fn();
const resolveReportAccessCore = vi.fn();
vi.mock("@/lib/boards/queries", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/boards/queries")>()),
  getBoardAccessCore: (...a: unknown[]) => getBoardAccessCore(...a),
}));
vi.mock("@/lib/reports/queries", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/reports/queries")>()),
  getReportCore: (...a: unknown[]) => getReportCore(...a),
}));
vi.mock("@/lib/reports/access", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/reports/access")>()),
  resolveReportAccessCore: (...a: unknown[]) => resolveReportAccessCore(...a),
}));

import {
  ACCESS_CHECK_FAILED_ERROR,
  BOARD_NOT_FOUND_ERROR,
  checkWriteAccess,
  GUEST_ERROR,
  NO_EDIT_ERROR,
  OWNER_ONLY_ERROR,
  ORG_LEVEL_WRITES,
  VIEW_ONLY_ERROR,
} from "./write-access";

const ID = "33333333-3333-4333-8333-333333333333";
const BOARD = "44444444-4444-4444-8444-444444444444";

const answers: Record<string, boolean | null> = {};
let row: { org_id: string; board_id: string } | null;
const rpc = vi.fn(async (fn: string) =>
  answers[fn] === null
    ? { data: null, error: { message: "boom" } }
    : { data: answers[fn] ?? false, error: null },
);
const client = {
  rpc,
  from: () => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }),
    }),
  }),
} as never;

const check = (tool: string, input: Record<string, unknown>) =>
  checkWriteAccess({
    client,
    actorId: "u-1",
    orgId: "o-1",
    descriptor: findDescriptor(tool)!,
    input,
    cache: new Map(),
  });

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(answers)) delete answers[k];
  row = { org_id: "o-1", board_id: BOARD };
});

describe("checkWriteAccess · boards", () => {
  it.each([
    ["update_item", { itemId: ID }],
    ["create_item", { groupId: ID, name: "x" }],
    ["add_comment", { itemId: ID, text: "x" }],
    ["manage_item", { action: "archive", itemId: ID }],
    ["manage_group", { action: "rename", groupId: ID, name: "x" }],
    ["manage_column", { action: "delete", columnId: ID }],
    ["manage_view", { action: "delete", viewId: ID }],
    ["manage_board", { action: "rename", boardId: BOARD, name: "x" }],
  ])("%s needs edit access", async (tool, input) => {
    answers.can_edit_board = false;
    expect(await check(tool, input)).toEqual({
      refusal: VIEW_ONLY_ERROR,
      boardId: BOARD,
    });
    answers.can_edit_board = true;
    expect(await check(tool, input)).toEqual({ refusal: null, boardId: BOARD });
  });

  it("refuses when the target cannot be found", async () => {
    row = null;
    answers.can_edit_board = true;
    expect(await check("update_item", { itemId: ID })).toEqual({
      refusal: BOARD_NOT_FOUND_ERROR,
      boardId: null,
    });
  });

  it("fails closed when the check errors", async () => {
    answers.can_edit_board = null;
    expect((await check("update_item", { itemId: ID })).refusal).toBe(
      ACCESS_CHECK_FAILED_ERROR,
    );
  });

  it.each(["archive", "restore"])(
    "%s of a board is owner-only",
    async (action) => {
      getBoardAccessCore.mockResolvedValue("editor");
      const input = { action, boardId: BOARD };
      expect((await check("manage_board", input)).refusal).toBe(
        OWNER_ONLY_ERROR,
      );
      getBoardAccessCore.mockResolvedValue("owner");
      expect((await check("manage_board", input)).refusal).toBeNull();
    },
  );

  // Neither changes the board: a copy is the person's own, and so is their time.
  it("lets a viewer duplicate a board and log their own time", async () => {
    answers.can_edit_board = false;
    expect(
      (await check("manage_board", { action: "duplicate", boardId: BOARD }))
        .refusal,
    ).toBeNull();
    expect(
      (await check("log_time_allocation", { itemId: ID })).refusal,
    ).toBeNull();
  });
});

describe("checkWriteAccess · goals, portfolios, reports, dashboards", () => {
  it.each([
    ["manage_goal", "can_edit_goal", { action: "delete", goalId: ID }],
    [
      "manage_portfolio",
      "can_edit_portfolio",
      { action: "add_board", portfolioId: ID, boardId: BOARD },
    ],
  ])("%s asks %s", async (tool, fn, input) => {
    answers[fn] = false;
    expect((await check(tool, input)).refusal).toBe(NO_EDIT_ERROR);
    answers[fn] = true;
    expect((await check(tool, input)).refusal).toBeNull();
  });

  it("asks the report's own access rule", async () => {
    const input = { action: "delete", reportId: ID };
    getReportCore.mockResolvedValue({ id: ID });
    resolveReportAccessCore.mockResolvedValue({ canEdit: false });
    expect((await check("manage_report", input)).refusal).toBe(NO_EDIT_ERROR);
    resolveReportAccessCore.mockResolvedValue({ canEdit: true });
    expect((await check("manage_report", input)).refusal).toBeNull();
    getReportCore.mockResolvedValue(null);
    expect((await check("manage_report", input)).refusal).toBe(NO_EDIT_ERROR);
  });

  it.each([
    ["manage_board", { action: "create" }],
    ["manage_goal", { action: "create" }],
    ["manage_portfolio", { action: "create" }],
    ["manage_report", { action: "create" }],
    ["manage_dashboard", { action: "rename", dashboardId: ID }],
    ["manage_widget", { action: "delete", widgetId: ID }],
  ])("%s %o is refused for a guest", async (tool, input) => {
    answers.is_org_guest = true;
    expect((await check(tool, input)).refusal).toBe(GUEST_ERROR);
    answers.is_org_guest = false;
    expect((await check(tool, input)).refusal).toBeNull();
  });
});

describe("every write in the catalog has a rule", () => {
  it("covers each write that addresses no board", () => {
    const uncovered = assistantDescriptors().flatMap((d) => {
      const actions =
        typeof d.scope === "string" ? [undefined] : Object.keys(d.scope);
      return actions.flatMap((action) => {
        const scope =
          typeof d.scope === "string" ? d.scope : d.scope[action as string];
        const isWrite = capabilityFor(d, action ? { action } : {}) !== null;
        return isWrite && scope === "none" && !ORG_LEVEL_WRITES.has(d.name)
          ? [`${d.name}.${action ?? "*"}`]
          : [];
      });
    });
    expect(uncovered).toEqual([]);
  });
});
