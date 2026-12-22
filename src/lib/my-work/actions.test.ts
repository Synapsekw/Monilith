import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  getUser: vi.fn(),
  markItemDoneCore: vi.fn(),
  setItemStatusCore: vi.fn(),
  setItemDueDateCore: vi.fn(),
  undoCellCore: vi.fn(),
  getMyWorkPageCore: vi.fn(),
  getMyWorkScope: vi.fn(),
}));
const CLIENT = { marker: "cookie-client" };
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => CLIENT }));
vi.mock("@/lib/auth/session", () => ({ getUser: m.getUser }));
vi.mock("@/lib/focus/row-actions-core", () => m);
vi.mock("./queries", () => m);

import {
  loadMyWork,
  markMyWorkDone,
  setMyWorkDueDate,
  setMyWorkStatus,
  undoMyWorkChange,
} from "./actions";
import { DEFAULT_VIEW } from "./view";

const ITEM = "11111111-1111-4111-8111-111111111111";
const COLUMN = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getUser.mockResolvedValue({ id: "u1" });
  m.getMyWorkScope.mockResolvedValue({
    user: { id: "u1" },
    org: { id: "o1" },
    today: "2026-12-22",
  });
});

describe("loadMyWork", () => {
  it("reads for the active organization and the member's day, and revalidates nothing", async () => {
    m.getMyWorkPageCore.mockResolvedValue({ ok: true, data: "page" });
    await loadMyWork({ view: DEFAULT_VIEW, offset: 100 });
    expect(m.getMyWorkPageCore).toHaveBeenCalledWith(CLIENT, {
      orgId: "o1",
      today: "2026-12-22",
      view: DEFAULT_VIEW,
      offset: 100,
    });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    { view: { ...DEFAULT_VIEW, board: "x" }, offset: 0 },
    { view: DEFAULT_VIEW, offset: -1 },
  ])("refuses %j before reading", async (input) => {
    expect((await loadMyWork(input)).ok).toBe(false);
    expect(m.getMyWorkPageCore).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller", async () => {
    m.getMyWorkScope.mockResolvedValue({ user: null, org: null });
    expect((await loadMyWork({ view: DEFAULT_VIEW, offset: 0 })).ok).toBe(
      false,
    );
  });
});

const undo = {
  itemId: ITEM,
  columnId: COLUMN,
  previous: null,
  written: { optionId: "o2" },
};
const writes = [
  ["done", () => markMyWorkDone({ itemId: ITEM }), m.markItemDoneCore],
  [
    "status",
    () => setMyWorkStatus({ itemId: ITEM, optionId: "o1" }),
    m.setItemStatusCore,
  ],
  [
    "clearing the date",
    () => setMyWorkDueDate({ itemId: ITEM, dueDate: null }),
    m.setItemDueDateCore,
  ],
  ["undo", () => undoMyWorkChange(undo), m.undoCellCore],
] as const;

describe.each(writes)("%s", (_name, run, core) => {
  it("writes as the signed-in member, then revalidates My Work only", async () => {
    core.mockResolvedValue({ ok: true, data: {} });
    expect((await run()).ok).toBe(true);
    expect(core.mock.calls[0][0]).toBe(CLIENT);
    expect(core.mock.calls[0][2]).toBe("u1");
    expect(m.revalidatePath.mock.calls).toEqual([["/my-work"]]);
  });

  it("does not revalidate a refused write", async () => {
    core.mockResolvedValue({ ok: false, error: "denied" });
    expect(await run()).toEqual({ ok: false, error: "denied" });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller", async () => {
    m.getUser.mockResolvedValue(null);
    expect((await run()).ok).toBe(false);
    expect(core).not.toHaveBeenCalled();
  });
});

it.each([
  () => markMyWorkDone({ itemId: "x" }),
  () => setMyWorkDueDate({ itemId: ITEM, dueDate: "2026-02-31" }),
  () => setMyWorkStatus({ itemId: ITEM, optionId: "" }),
  () => undoMyWorkChange({ ...undo, columnId: "x" }),
])("refuses a malformed request before writing", async (run) => {
  expect((await run()).ok).toBe(false);
  expect(m.revalidatePath).not.toHaveBeenCalled();
});
