import { describe, expect, it } from "vitest";

import { previewWorkRoles } from "./work-preview";

const cell = (item_id: string, column_id: string, value: unknown) =>
  ({ item_id, column_id, value }) as never;
const rule = {
  ownerColumn: { id: "own" },
  supportColumn: { id: "sup" },
  startColumn: { id: "start" },
  dueColumn: { id: "due" },
};

describe("previewWorkRoles", () => {
  it("counts owned, support-only and start-after-due items", () => {
    const items = [
      { id: "a", parent_id: null },
      { id: "b", parent_id: null },
      { id: "c", parent_id: null },
      { id: "sub", parent_id: "a" },
    ];
    const cellValues = [
      cell("a", "own", { userIds: ["u1"] }),
      cell("a", "sup", { userIds: ["u2"] }),
      cell("a", "start", { date: "2026-03-09", end: "2026-03-30" }),
      cell("a", "due", { date: "2026-03-01", end: "2026-03-10" }),
      cell("b", "own", { userIds: [] }),
      cell("b", "sup", { userIds: ["u2"] }),
      cell("b", "start", { date: "2026-03-11" }),
      cell("b", "due", { date: "2026-03-10" }),
      cell("sub", "own", { userIds: ["u1"] }),
    ];
    expect(previewWorkRoles({ items, cellValues }, rule)).toEqual({
      total: 3,
      owned: 1,
      supportOnly: 1,
      startAfterDue: 1,
    });
  });

  it("copes with a board that has none of the columns", () => {
    const none = {
      ownerColumn: null,
      supportColumn: null,
      startColumn: null,
      dueColumn: null,
    };
    expect(
      previewWorkRoles(
        { items: [{ id: "a", parent_id: null }], cellValues: [] },
        none,
      ),
    ).toEqual({ total: 1, owned: 0, supportOnly: 0, startAfterDue: 0 });
  });
});
