import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getUser,
  resolveActiveOrg,
  getUserTimeZoneCached,
  rpc,
  getFocusTodayCore,
  requireAiEntitlement,
} = vi.hoisted(() => ({
  getUser: vi.fn(),
  resolveActiveOrg: vi.fn(),
  getUserTimeZoneCached: vi.fn(),
  rpc: vi.fn(),
  getFocusTodayCore: vi.fn(),
  requireAiEntitlement: vi.fn(),
}));
vi.mock("@/lib/focus/queries", () => ({
  FOCUS_MAX_LIMIT: 50,
  getFocusTodayCore: (...a: unknown[]) => getFocusTodayCore(...a),
}));
vi.mock("@/lib/ai/entitlement", () => ({
  requireAiEntitlement: (...a: unknown[]) => requireAiEntitlement(...a),
}));
vi.mock("@/lib/auth/session", () => ({ getUser: () => getUser() }));
vi.mock("@/lib/org/active", () => ({
  resolveActiveOrg: () => resolveActiveOrg(),
}));
vi.mock("@/lib/profile/queries-cached", () => ({
  getUserTimeZoneCached: (id: string) => getUserTimeZoneCached(id),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));

// Unless a test arranges otherwise, focus and the entitlement are inert, so the
// pre-existing page tests keep exercising the list alone.
beforeEach(() => {
  getFocusTodayCore.mockReset();
  getFocusTodayCore.mockResolvedValue({ ok: false, error: "unarranged" });
  requireAiEntitlement.mockReset();
  requireAiEntitlement.mockResolvedValue(undefined);
});

import {
  getMyWorkItemsCore,
  getMyWorkPageData,
  getMyWorkPageCore,
  MY_WORK_ITEM_LIMIT,
} from "./queries";
import { workPageWire } from "./fixtures";
import { DEFAULT_VIEW } from "./view";

type Row = {
  item_id: string;
  item_name: string;
  board_id: string;
  board_name: string | null;
  group_name: string | null;
  due_date: string | null;
  status_label: string | null;
  status_color: string | null;
  role: string;
  org_id: string;
};

const ROW: Row = {
  item_id: "i1",
  item_name: "Ship it",
  board_id: "b1",
  board_name: "Launch",
  group_name: "Sprint 1",
  due_date: "2026-07-10",
  status_label: "Working on it",
  status_color: "#e8a33d",
  role: "owner",
  org_id: "o1",
};

/** The RPC returns one org's open items: the double applies p_org_id and p_limit. */
function serveRows(rows: Row[]) {
  rpc.mockImplementation(
    async (_fn: string, a: { p_org_id: string; p_limit: number }) => ({
      data: rows
        .filter((r) => r.org_id === a.p_org_id)
        .slice(0, a.p_limit)
        .map((r) => {
          const { org_id, ...rest } = r;
          void org_id;
          return rest;
        }),
      error: null,
    }),
  );
}

describe("getMyWorkItemsCore", () => {
  const client = { rpc } as never;

  it("passes the org and the caller's limit, and keeps the RPC's order", async () => {
    rpc.mockReset();
    serveRows([
      { ...ROW, item_id: "first", due_date: "2026-01-01" },
      { ...ROW, item_id: "second", due_date: "2026-02-01" },
      { ...ROW, item_id: "third", due_date: null },
    ]);
    const result = await getMyWorkItemsCore(client, { orgId: "o1", limit: 2 });
    expect(rpc).toHaveBeenCalledWith("get_my_open_work_v2", {
      p_org_id: "o1",
      p_limit: 2,
    });
    expect(result.ok && result.items.map((i) => i.itemId)).toEqual([
      "first",
      "second",
    ]);
  });

  it("asks for the default cap and fills what is missing", async () => {
    rpc.mockReset();
    serveRows([
      { ...ROW, board_name: null, status_label: null, status_color: null },
    ]);
    const result = await getMyWorkItemsCore(client, { orgId: "o1" });
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_limit: MY_WORK_ITEM_LIMIT,
    });
    expect(result.ok && result.items[0]).toMatchObject({
      boardName: "Unknown board",
      status: null,
    });
  });

  it("carries the caller's role on each item", async () => {
    rpc.mockReset();
    serveRows([ROW, { ...ROW, item_id: "i2", role: "supporting" }]);
    const result = await getMyWorkItemsCore(client, { orgId: "o1" });
    expect(result.ok && result.items.map((i) => i.role)).toEqual([
      "owner",
      "supporting",
    ]);
  });

  it("returns ok:false with the message instead of an empty list on failure", async () => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect(await getMyWorkItemsCore(client, { orgId: "o1" })).toEqual({
      ok: false,
      error: "boom",
    });
  });
});

describe("getMyWorkPageCore", () => {
  const client = { rpc } as never;
  const view = {
    ...DEFAULT_VIEW,
    q: "50%",
    due: "week" as const,
    status: "",
    group: "board" as const,
  };

  it("sends the whole view, so nothing is filtered after the page is cut", async () => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: workPageWire(), error: null });
    // A Tuesday: the week ends on Sunday the 27th.
    const res = await getMyWorkPageCore(client, {
      orgId: "o1",
      today: "2026-12-22",
      view,
      offset: 200,
    });
    expect(rpc).toHaveBeenCalledWith("get_my_work_page", {
      p_org_id: "o1",
      p_today: "2026-12-22",
      p_week_end: "2026-12-27",
      p_search: "50%",
      p_due: "week",
      p_board: null,
      p_status: "",
      p_group: "board",
      p_limit: 100,
      p_offset: 200,
    });
    expect(res.ok && res.data.today).toBe("2026-12-22");
  });

  it.each([
    { data: null, error: { message: "boom" } },
    { data: null, error: null },
    { data: { rows: [] }, error: null },
  ])("reports %j as a failure, never as no work", async (answer) => {
    rpc.mockReset();
    rpc.mockResolvedValue(answer);
    const res = await getMyWorkPageCore(client, {
      orgId: "o1",
      today: "2026-12-22",
      view: DEFAULT_VIEW,
      offset: 0,
    });
    expect(res.ok).toBe(false);
  });
});

describe("getMyWorkPageData", () => {
  const FOCUS = {
    today: "2026-11-14",
    timezoneAssumed: false,
    items: [],
    totals: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    ordering: "current",
  };
  const load = () => getMyWorkPageData(DEFAULT_VIEW);

  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: workPageWire(), error: null });
    getUser.mockResolvedValue({ id: "u1" });
    resolveActiveOrg.mockResolvedValue({ id: "o1" });
    getUserTimeZoneCached.mockResolvedValue("UTC");
    getFocusTodayCore.mockResolvedValue({ ok: true, data: FOCUS });
  });

  it.each([
    ["the member's own zone", "Asia/Tokyo", undefined, "2026-11-15"],
    [
      "the organization's when they have none",
      null,
      "Asia/Tokyo",
      "2026-11-15",
    ],
    ["UTC when neither is set", null, undefined, "2026-11-14"],
  ])("takes the day from %s", async (_n, own, org, day) => {
    getUserTimeZoneCached.mockResolvedValue(own);
    resolveActiveOrg.mockResolvedValue({ id: "o1", timezone: org });
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 10, 14, 22, 30));
    try {
      expect((await load()).list?.today).toBe(day);
      expect(rpc.mock.calls[0][1]).toMatchObject({ p_today: day });
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads the list, Today and the entitlement once each", async () => {
    const page = await load();
    expect(page).toMatchObject({ orgId: "o1", canAsk: true });
    expect(page.focus).toBe(FOCUS);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(getFocusTodayCore.mock.calls.map((c) => c[1])).toEqual([
      // The function's own maximum: "Show more" reveals rows from memory.
      { orgId: "o1", userId: "u1", orgTimeZone: null, limit: 50 },
    ]);
    expect(requireAiEntitlement).toHaveBeenCalledWith("o1", "ask_pulse");
  });

  it("keeps the list when Today fails, and Today when the list fails", async () => {
    getFocusTodayCore.mockResolvedValue({ ok: false, error: "boom" });
    let page = await load();
    expect(page.focus).toBeNull();
    expect(page.list?.rows).toHaveLength(1);

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    getFocusTodayCore.mockResolvedValue({ ok: true, data: FOCUS });
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    page = await load();
    expect(page.list).toBeNull();
    expect(page.focus).toBe(FOCUS);
    log.mockRestore();
  });

  it("does not offer Ask when the entitlement check throws", async () => {
    requireAiEntitlement.mockRejectedValue(new Error("disabled"));
    const page = await load();
    expect(page.canAsk).toBe(false);
    expect(page.focus).toBe(FOCUS);
  });

  it("reads nothing for a signed-out caller", async () => {
    getUser.mockResolvedValue(null);
    expect(await load()).toEqual({
      orgId: null,
      list: null,
      focus: null,
      canAsk: false,
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(getFocusTodayCore).not.toHaveBeenCalled();
    expect(requireAiEntitlement).not.toHaveBeenCalled();
  });
});
