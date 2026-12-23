import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json, Tables } from "@/types/database.types";
import { fail, type ActionResult } from "@/lib/actions/result";
import { upsertCellCore } from "@/lib/boards/actions/cell-core";
import { parseColumnOptions } from "@/lib/boards/column-options";
import { resolveWorkRule, type WorkRule } from "@/lib/boards/work-guess";
import { pickDoneOption, withDueDate } from "./row-actions";

type RuleColumn = Pick<
  Tables<"columns">,
  "id" | "name" | "kind" | "position" | "settings"
>;

/**
 * The work rule of the board an item lives on: two bounded, RLS-scoped round
 * trips (the item, then its board's settings and columns together). The rule
 * is resolved by `resolveWorkRule`, the TypeScript twin of `public.item_facts`,
 * so the column an action writes to is the one the Today list read from.
 */
async function loadItemRule(
  supabase: SupabaseClient<Database>,
  itemId: string,
): Promise<ActionResult<WorkRule<RuleColumn>>> {
  const { data: item, error: itemErr } = await supabase
    .from("items")
    .select("board_id")
    .eq("id", itemId)
    .maybeSingle();
  if (itemErr || !item) return fail("Item not found.");

  const [{ data: board, error: boardErr }, { data: columns, error: colErr }] =
    await Promise.all([
      supabase
        .from("boards")
        .select(
          "work_status_column_id, work_done_option_ids, work_due_column_id",
        )
        .eq("id", item.board_id)
        .maybeSingle(),
      supabase
        .from("columns")
        .select("id, name, kind, position, settings, created_at")
        .eq("board_id", item.board_id)
        .in("kind", ["status", "date"]),
    ]);
  if (boardErr || !board) return fail("Board not found.");
  if (colErr) return fail(colErr.message);
  return { ok: true, data: resolveWorkRule(columns ?? [], board) };
}

/** What Undo needs: the cell before and after one write (null = empty). */
export type CellUndo = {
  itemId: string;
  columnId: string;
  previous: Json | null;
  written: Json | null;
};

async function readCell(
  supabase: SupabaseClient<Database>,
  itemId: string,
  columnId: string,
): Promise<ActionResult<Json | null>> {
  const { data, error } = await supabase
    .from("cell_values")
    .select("value")
    .eq("item_id", itemId)
    .eq("column_id", columnId)
    .maybeSingle();
  if (error) return fail(error.message);
  return { ok: true, data: data?.value ?? null };
}

/** Write one cell, or empty it (a missing row is an empty cell). */
async function writeCell(
  supabase: SupabaseClient<Database>,
  cell: { itemId: string; columnId: string; value: unknown },
  actorId: string | null,
): Promise<ActionResult<Json | null>> {
  if (cell.value === null) {
    // `select` so a delete that RLS filters to nothing is not called a success.
    const { data, error } = await supabase
      .from("cell_values")
      .delete()
      .eq("item_id", cell.itemId)
      .eq("column_id", cell.columnId)
      .select("item_id");
    if (error) return fail(error.message);
    if (!data?.length) return fail("You can view this board, not edit it.");
    return { ok: true, data: null };
  }
  const res = await upsertCellCore(supabase, cell, actorId);
  if (!res.ok) return res;
  return { ok: true, data: res.data.cell.value };
}

async function writeWithUndo(
  supabase: SupabaseClient<Database>,
  cell: { itemId: string; columnId: string },
  next: (previous: Json | null) => unknown,
  actorId: string | null,
): Promise<ActionResult<CellUndo>> {
  const previous = await readCell(supabase, cell.itemId, cell.columnId);
  if (!previous.ok) return previous;
  const value = next(previous.data);
  // Clearing an empty cell: nothing to write, and nothing was refused.
  if (value === null && previous.data === null)
    return { ok: true, data: { ...cell, previous: null, written: null } };
  const written = await writeCell(supabase, { ...cell, value }, actorId);
  if (!written.ok) return written;
  return {
    ok: true,
    data: { ...cell, previous: previous.data, written: written.data },
  };
}

/** Same JSON whatever the key order: Postgres stores jsonb keys in its own. */
function sameJson(a: Json | null, b: Json | null): boolean {
  const flat = (v: unknown): string =>
    JSON.stringify(v, (_k, x: unknown) =>
      x !== null && typeof x === "object" && !Array.isArray(x)
        ? Object.fromEntries(
            Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1)),
          )
        : x,
    );
  return flat(a) === flat(b);
}

/**
 * Put a cell back to what it held before a write from My Work. Refused when
 * the cell no longer holds what that write left, so Undo does not overwrite a
 * change someone made since (the check and the write are two requests, so a
 * change in the moment between them can still lose). Access is the write path's own (RLS).
 */
export async function undoCellCore(
  supabase: SupabaseClient<Database>,
  undo: CellUndo,
  actorId: string | null,
): Promise<ActionResult> {
  const now = await readCell(supabase, undo.itemId, undo.columnId);
  if (!now.ok) return now;
  if (!sameJson(now.data, undo.written))
    return fail("It has changed again since, so it was left as it is.");
  if (undo.previous === null && now.data === null)
    return { ok: true, data: undefined };
  const res = await writeCell(
    supabase,
    { itemId: undo.itemId, columnId: undo.columnId, value: undo.previous },
    actorId,
  );
  return res.ok ? { ok: true, data: undefined } : res;
}

/**
 * Mark an item done: set its board's status column to the board's done option
 * (Work tracking settings, else the label guess). The write itself is
 * `upsertCellCore`, the one cell-write path, so the board-integrity guard, the
 * value validation and RLS (`can_edit_board`) are exactly those of editing the
 * status cell on the board. A view-only member is refused there.
 */
export async function markItemDoneCore(
  supabase: SupabaseClient<Database>,
  input: { itemId: string },
  actorId: string | null,
): Promise<ActionResult<{ optionLabel: string; undo: CellUndo }>> {
  const rule = await loadItemRule(supabase, input.itemId);
  if (!rule.ok) return rule;
  const column = rule.data.statusColumn;
  if (!column)
    return fail(
      "This board has no status column, so nothing can be marked done.",
    );
  const option = pickDoneOption(parseColumnOptions(column.settings), rule.data);
  if (!option)
    return fail(
      "This board has no done status. Choose one in the board's Work tracking settings.",
    );
  const res = await writeWithUndo(
    supabase,
    { itemId: input.itemId, columnId: column.id },
    () => ({ optionId: option.id }),
    actorId,
  );
  if (!res.ok) return res;
  return { ok: true, data: { optionLabel: option.label, undo: res.data } };
}

/** Set an item's status to one of its own board's options. */
export async function setItemStatusCore(
  supabase: SupabaseClient<Database>,
  input: { itemId: string; optionId: string },
  actorId: string | null,
): Promise<ActionResult<{ optionLabel: string; undo: CellUndo }>> {
  const rule = await loadItemRule(supabase, input.itemId);
  if (!rule.ok) return rule;
  const column = rule.data.statusColumn;
  if (!column) return fail("This board has no status column.");
  const option = parseColumnOptions(column.settings).find(
    (o) => o.id === input.optionId,
  );
  if (!option) return fail("That status is no longer on this board.");
  const res = await writeWithUndo(
    supabase,
    { itemId: input.itemId, columnId: column.id },
    () => ({ optionId: option.id }),
    actorId,
  );
  if (!res.ok) return res;
  return { ok: true, data: { optionLabel: option.label, undo: res.data } };
}

/**
 * Change an item's due date: write the board's due date column (Work tracking
 * settings, else the name guess) through `upsertCellCore`. A date range keeps
 * its start (see `withDueDate`). Null empties the cell.
 */
export async function setItemDueDateCore(
  supabase: SupabaseClient<Database>,
  input: { itemId: string; dueDate: string | null },
  actorId: string | null,
): Promise<ActionResult<{ dueDate: string | null; undo: CellUndo }>> {
  const rule = await loadItemRule(supabase, input.itemId);
  if (!rule.ok) return rule;
  const column = rule.data.dueColumn;
  if (!column)
    return fail(
      "This board has no due date column, so the date cannot be changed here.",
    );

  const due = input.dueDate;
  const res = await writeWithUndo(
    supabase,
    { itemId: input.itemId, columnId: column.id },
    (previous) => (due === null ? null : withDueDate(previous, due)),
    actorId,
  );
  if (!res.ok) return res;
  return { ok: true, data: { dueDate: due, undo: res.data } };
}
