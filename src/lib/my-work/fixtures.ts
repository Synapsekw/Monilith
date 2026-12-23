import type { WorkPage, WorkRow } from "./view";

/** Sample data for tests. */
export function workRow(over: Partial<WorkRow> & { itemId: string }): WorkRow {
  return {
    name: over.itemId,
    boardId: "b1",
    boardName: "Launch",
    groupName: "Sprint 1",
    isSubItem: false,
    parentName: null,
    role: "owner",
    dueDate: null,
    statusOptionId: "o1",
    status: { label: "Working on it", color: "#e8a33d" },
    groupKey: "none",
    ...over,
  };
}

export function workPage(rows: WorkRow[], over: Partial<WorkPage> = {}) {
  const keys = [...new Set(rows.map((r) => r.groupKey))];
  const of = (key: string) => rows.filter((r) => r.groupKey === key).length;
  const page: WorkPage = {
    today: "2026-12-22",
    rows,
    total: rows.length,
    groups: keys.map((key) => ({ key, label: `Group ${key}`, total: of(key) })),
    counts: Object.fromEntries(keys.map((k) => [k, of(k)])),
    boards: {
      b1: {
        canEdit: true,
        hasStatus: true,
        hasDue: true,
        options: [
          { id: "o1", label: "Working on it", color: "#e8a33d" },
          { id: "o2", label: "Done", color: "#3dbb6e" },
        ],
      },
      b2: { canEdit: false, hasStatus: true, hasDue: true, options: [] },
    },
    boardChoices: [{ id: "b1", name: "Launch" }],
    statusChoices: ["Working on it", null],
    openTotal: rows.length,
    subTotal: 0,
    nextDue: null,
    ...over,
  };
  return page;
}

/** What `get_my_work_page` returns, before parsing. */
export const workPageWire = () => ({
  rows: [
    {
      item_id: "i1",
      name: "Ship it",
      board_id: "b1",
      board_name: "Launch",
      group_name: null,
      parent_name: "Release",
      is_sub_item: true,
      role: "owner",
      due_date: "2026-12-20",
      status_option_id: null,
      status_label: null,
      status_color: null,
      group_key: "overdue",
    },
  ],
  total: 1,
  groups: [{ key: "overdue", label: null, total: 1 }],
  counts: { overdue: 1 },
  boards: {
    b1: {
      can_edit: true,
      has_status: true,
      has_due: false,
      options: [{ id: "o1", label: "Done", color: "#3dbb6e" }],
    },
  },
  board_choices: [{ id: "b1", name: "Launch" }],
  status_choices: [null],
  open_total: 1,
  sub_total: 1,
  next_due: { name: "Ship it", due_date: "2026-12-20" },
});
