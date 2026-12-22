import { describe, expect, it } from "vitest";
import type { BoardPayload } from "@/lib/boards/queries";
import {
  pickFieldColumns,
  resolveCreateItem,
  resolveMoveItem,
} from "./resolve";

// Minimal board payload shape the resolver reads (mirror getBoardPayload's return).
const payload = {
  board: { id: "b1", name: "Roadmap" },
  groups: [{ id: "g1", name: "Backlog" }],
  columns: [
    { id: "c-due", name: "Due", kind: "date" },
    {
      id: "c-status",
      name: "Status",
      kind: "status",
      settings: { options: [{ id: "o1", label: "In progress" }] },
    },
    { id: "c-owner", name: "Owner", kind: "people" },
  ],
  items: [],
  cellValues: [],
} as unknown as BoardPayload;

const members = [{ userId: "u1", name: "Dana Ruiz" }];

describe("pickFieldColumns", () => {
  it("maps date/status/people kinds to their column ids", () => {
    const { dateColumnId, statusColumnId, peopleColumnId, warnings } =
      pickFieldColumns(payload);
    expect(dateColumnId).toBe("c-due");
    expect(statusColumnId).toBe("c-status");
    expect(peopleColumnId).toBe("c-owner");
    expect(warnings).toEqual([]);
  });

  it("warns and picks a hinted column when >1 date column exists", () => {
    const multi = {
      ...payload,
      columns: [
        { id: "c-created", name: "Created", kind: "date" },
        { id: "c-due", name: "Due date", kind: "date" },
      ],
    } as unknown as BoardPayload;
    const { dateColumnId, warnings } = pickFieldColumns(multi);
    expect(dateColumnId).toBe("c-due");
    expect(warnings.some((w) => w.includes("date columns"))).toBe(true);
  });
});

describe("pickFieldColumns follows the board's Work tracking rule", () => {
  const columns = [
    { id: "c-sup", name: "Support", kind: "people", position: 1 },
    { id: "c-own", name: "Owner", kind: "people", position: 2 },
    { id: "c-start", name: "Start date", kind: "date", position: 3 },
    { id: "c-end", name: "Finish", kind: "date", position: 4 },
  ];

  it("writes the owner and due columns, not the first by position", () => {
    const picked = pickFieldColumns({
      ...payload,
      columns,
    } as unknown as BoardPayload);
    expect(picked.peopleColumnId).toBe("c-own");
    expect(picked.dateColumnId).toBe("c-end");
  });

  it("uses the columns chosen in Work tracking", () => {
    const picked = pickFieldColumns({
      ...payload,
      board: {
        id: "b1",
        name: "Roadmap",
        work_owner_column_id: "c-sup",
        work_due_column_id: "c-start",
      },
      columns,
    } as unknown as BoardPayload);
    expect(picked.peopleColumnId).toBe("c-sup");
    expect(picked.dateColumnId).toBe("c-start");
  });
});

describe("resolveCreateItem", () => {
  it("builds a summary + resolves owner/status labels", () => {
    const v = resolveCreateItem(payload, members, {
      kind: "create_item",
      boardId: "b1",
      groupId: "g1",
      name: "Ship v2",
      fields: {
        ownerUserIds: ["u1"],
        dueDate: "2026-07-17",
        statusOptionId: "o1",
      },
    });
    expect(v.kind).toBe("ok");
    if (v.kind !== "ok") return;
    expect(v.action.summary).toContain("Ship v2");
    expect(v.action.summary).toContain("Backlog");
    expect(v.action.summary).toContain("Dana Ruiz");
    expect(v.action.summary).toContain("In progress");
    expect(v.action.warnings).toEqual([]);
  });

  it("errors when the group is not on the board", () => {
    const v = resolveCreateItem(payload, members, {
      kind: "create_item",
      boardId: "b1",
      groupId: "nope",
      name: "X",
    });
    expect(v.kind).toBe("error");
  });

  it("does not assert the group is absent when it may just be archived", () => {
    const v = resolveCreateItem(payload, members, {
      kind: "create_item",
      boardId: "b1",
      groupId: "g-archived",
      name: "X",
    });
    expect(v).toEqual({
      kind: "error",
      // getBoardPayload filters archived groups out, so "isn't on this board"
      // is a claim the resolver cannot support — the same inaccuracy already
      // fixed for the move path below.
      error:
        "I couldn't find that group on this board — it may have been archived.",
    });
  });
});

// Two groups and one top-level item — the shape a move needs. Same idiom as
// the module-level `payload` above; kept separate so the existing cases that
// rely on `items: []` and a single group are untouched.
const movePayload = {
  board: { id: "b1", name: "Roadmap" },
  groups: [
    { id: "g-backlog", name: "Backlog" },
    { id: "g-software", name: "Software" },
  ],
  columns: [],
  items: [
    { id: "i-qysea", name: "QYSEA", group_id: "g-backlog", parent_id: null },
  ],
  cellValues: [],
} as unknown as BoardPayload;

describe("resolveMoveItem", () => {
  it("summarises the move with both group names", () => {
    const r = resolveMoveItem(movePayload, {
      kind: "move_item",
      boardId: "b1",
      itemId: "i-qysea",
      groupId: "g-software",
    });
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.action.summary).toBe('Move "QYSEA" from Backlog to Software');
    expect(r.action.warnings).toEqual([]);
  });

  it("refuses an item that is not on this board", () => {
    const r = resolveMoveItem(movePayload, {
      kind: "move_item",
      boardId: "b1",
      itemId: "i-elsewhere",
      groupId: "g-software",
    });
    expect(r).toEqual({
      kind: "error",
      error: "That item isn't on this board.",
    });
  });

  it("refuses an unfindable target group without blaming cross-board alone", () => {
    const r = resolveMoveItem(movePayload, {
      kind: "move_item",
      boardId: "b1",
      itemId: "i-qysea",
      groupId: "g-on-another-board",
    });
    expect(r).toEqual({
      kind: "error",
      // An archived group is filtered out of the payload too, so the message
      // must not claim cross-board as the only cause — while still saying a
      // cross-board move is unsupported.
      error:
        "I couldn't find that group on this board — it may have been archived. Moving an item to a different board isn't supported.",
    });
  });

  it("refuses a subitem, matching what moveItem itself enforces", () => {
    const withSub = {
      ...movePayload,
      items: [
        {
          id: "i-sub",
          name: "Sub",
          group_id: "g-backlog",
          parent_id: "i-qysea",
        },
      ],
    } as unknown as BoardPayload;
    const r = resolveMoveItem(withSub, {
      kind: "move_item",
      boardId: "b1",
      itemId: "i-sub",
      groupId: "g-software",
    });
    expect(r).toEqual({
      kind: "error",
      error: "Subitems can't be moved between groups.",
    });
  });

  it("refuses a move to the group the item is already in", () => {
    const r = resolveMoveItem(movePayload, {
      kind: "move_item",
      boardId: "b1",
      itemId: "i-qysea",
      groupId: "g-backlog",
    });
    expect(r).toEqual({
      kind: "error",
      // Quoted, like every neighbouring message — an item whose NAME is a
      // sentence fragment would otherwise render ambiguously.
      error: '"QYSEA" is already in Backlog.',
    });
  });
});
