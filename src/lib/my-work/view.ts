import * as z from "zod";
import { optionSchema, type ColumnOption } from "@/lib/validations/boards";
import { BUCKET_LABEL, type MyWorkBucket, type MyWorkRole } from "./bucket";

/**
 * What the "All my work" list shows and how it is asked for. Pure, so the
 * server page, the Server Action and the client list share one definition.
 */
export const WORK_PAGE = 100;

export const WORK_DUE = [
  "all",
  "overdue",
  "today",
  "week",
  "later",
  "none",
  "supporting",
] as const satisfies readonly ("all" | MyWorkBucket)[];
export const WORK_GROUPINGS = ["due", "board", "status"] as const;

export type WorkDue = (typeof WORK_DUE)[number];
export type WorkGrouping = (typeof WORK_GROUPINGS)[number];

export const workViewSchema = z.object({
  q: z.string().trim().max(200),
  due: z.enum(WORK_DUE),
  board: z.uuid().nullable(),
  /** A status label. Null = any; "" = items without a status. */
  status: z.string().max(200).nullable(),
  group: z.enum(WORK_GROUPINGS),
});
export type WorkView = z.infer<typeof workViewSchema>;

export const DEFAULT_VIEW: WorkView = {
  q: "",
  due: "all",
  board: null,
  status: null,
  group: "due",
};

/** "No status" in the URL, where an empty value means "not set". */
const NO_STATUS = "~none";

/** Read a view from the URL. Anything unreadable falls back, field by field. */
export function parseWorkView(
  get: (key: string) => string | null | undefined,
): WorkView {
  const { q, due, board, status, group } = workViewSchema.shape;
  const rawStatus = get("status") || null;
  return {
    q: q.catch("").parse((get("q") ?? "").slice(0, 200)),
    due: due.catch("all").parse(get("due") ?? "all"),
    board: board.catch(null).parse(get("board") ?? null),
    status: status.catch(null).parse(rawStatus === NO_STATUS ? "" : rawStatus),
    group: group.catch("due").parse(get("group") ?? "due"),
  };
}

/** The URL parameters of a view. Null = the default, so left out. */
export function workViewParams(view: WorkView): Record<string, string | null> {
  return {
    q: view.q || null,
    due: view.due === "all" ? null : view.due,
    board: view.board,
    status: view.status === "" ? NO_STATUS : view.status,
    group: view.group === "due" ? null : view.group,
  };
}

export const sameView = (a: WorkView, b: WorkView) =>
  a.q === b.q &&
  a.due === b.due &&
  a.board === b.board &&
  a.status === b.status &&
  a.group === b.group;

/** Grouping changes the order, not which items are listed. */
export const isFiltered = (v: WorkView) =>
  !sameView({ ...v, group: "due" }, DEFAULT_VIEW);

export type WorkRow = {
  itemId: string;
  name: string;
  boardId: string;
  boardName: string;
  groupName: string | null;
  isSubItem: boolean;
  parentName: string | null;
  role: MyWorkRole;
  dueDate: string | null;
  statusOptionId: string | null;
  status: { label: string; color: string } | null;
  groupKey: string;
};
export type WorkGroup = { key: string; label: string; total: number };
/** What an edit on one of the listed boards can write. */
export type WorkBoard = {
  canEdit: boolean;
  hasStatus: boolean;
  hasDue: boolean;
  options: ColumnOption[];
};
export type WorkPage = {
  /** The member's own day the page was read on. */
  today: string;
  rows: WorkRow[];
  /** Items matching the view, on every page. */
  total: number;
  groups: WorkGroup[];
  counts: Partial<Record<MyWorkBucket, number>>;
  boards: Record<string, WorkBoard>;
  boardChoices: { id: string; name: string }[];
  /** Null = some item has no status. */
  statusChoices: (string | null)[];
  openTotal: number;
  subTotal: number;
  nextDue: { name: string; dueDate: string } | null;
};

const text = z.string();
const maybe = z.string().nullable();
const wire = z.object({
  rows: z.array(
    z.object({
      item_id: text,
      name: text,
      board_id: text,
      board_name: text,
      group_name: maybe,
      parent_name: maybe,
      is_sub_item: z.boolean(),
      role: z.enum(["owner", "supporting"]),
      due_date: maybe,
      status_option_id: maybe,
      status_label: maybe,
      status_color: maybe,
      group_key: text,
    }),
  ),
  total: z.number(),
  groups: z.array(z.object({ key: text, label: maybe, total: z.number() })),
  counts: z.record(text, z.number()),
  boards: z.record(
    text,
    z.object({
      can_edit: z.boolean(),
      has_status: z.boolean(),
      has_due: z.boolean(),
      // One malformed option costs that board its status menu, not the page.
      options: optionSchema.array().catch([]),
    }),
  ),
  board_choices: z.array(z.object({ id: text, name: text })),
  status_choices: z.array(maybe),
  open_total: z.number(),
  sub_total: z.number(),
  next_due: z.object({ name: text, due_date: text }).nullable(),
});

const isBucket = (key: string): key is MyWorkBucket => key in BUCKET_LABEL;

/** Read `get_my_work_page`'s value. Null when it is not the shape we expect. */
export function parseWorkPage(value: unknown, today: string): WorkPage | null {
  const parsed = wire.safeParse(value);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    today,
    rows: d.rows.map((r) => ({
      itemId: r.item_id,
      name: r.name,
      boardId: r.board_id,
      boardName: r.board_name,
      groupName: r.group_name,
      isSubItem: r.is_sub_item,
      parentName: r.parent_name,
      role: r.role,
      dueDate: r.due_date,
      statusOptionId: r.status_option_id,
      status:
        r.status_label === null
          ? null
          : { label: r.status_label, color: r.status_color ?? "" },
      groupKey: r.group_key,
    })),
    total: d.total,
    groups: d.groups.map((g) => ({
      key: g.key,
      total: g.total,
      label: isBucket(g.key) ? BUCKET_LABEL[g.key] : (g.label ?? "No status"),
    })),
    counts: d.counts,
    boards: Object.fromEntries(
      Object.entries(d.boards).map(([id, b]) => [
        id,
        {
          canEdit: b.can_edit,
          hasStatus: b.has_status,
          hasDue: b.has_due,
          options: b.options,
        },
      ]),
    ),
    boardChoices: d.board_choices,
    statusChoices: d.status_choices,
    openTotal: d.open_total,
    subTotal: d.sub_total,
    nextDue: d.next_due && {
      name: d.next_due.name,
      dueDate: d.next_due.due_date,
    },
  };
}
