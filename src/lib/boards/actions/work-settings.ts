"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { guessDueColumn } from "@/lib/boards/work-guess";
import { fail, type ActionResult } from "@/lib/actions/result";

const schema = z.object({
  boardId: z.uuid(),
  statusColumnId: z.uuid().nullable(),
  doneOptionIds: z.array(z.string().min(1)).min(1).max(50).nullable(),
  dueColumnId: z.uuid().nullable(),
  ownerColumnId: z.uuid().nullable(),
  supportColumnId: z.uuid().nullable(),
  startColumnId: z.uuid().nullable(),
});

/**
 * Which column is the status, which options mean done, and which columns hold
 * the due date, start date, owner and support (spec 4.2). Null clears a setting back to the live guess. RLS
 * (`boards: update if can edit`) decides who may save. The schema does not
 * enforce that the chosen columns belong to the board or are of the right
 * kind, so this action is the only guard for that.
 */
export async function updateBoardWorkSettings(input: {
  boardId: string;
  statusColumnId: string | null;
  doneOptionIds: string[] | null;
  dueColumnId: string | null;
  ownerColumnId: string | null;
  supportColumnId: string | null;
  startColumnId: string | null;
}): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const {
    boardId,
    statusColumnId,
    doneOptionIds,
    dueColumnId,
    ownerColumnId,
    supportColumnId,
    startColumnId,
  } = parsed.data;

  if (doneOptionIds && !statusColumnId)
    return fail("Choose the status column before its done options.");
  if (ownerColumnId && ownerColumnId === supportColumnId)
    return fail("Owner and support need different columns.");
  if (startColumnId && startColumnId === dueColumnId)
    return fail("Start date and due date need different columns.");

  const supabase = await createClient();
  const ids = [
    statusColumnId,
    dueColumnId,
    ownerColumnId,
    supportColumnId,
    startColumnId,
  ].filter((v): v is string => v !== null);
  // Every column of this one board: the automatic due date depends on them all.
  const { data: cols, error: colErr } = ids.length
    ? await supabase
        .from("columns")
        .select("id, name, kind, position, settings, created_at")
        .eq("board_id", boardId)
    : { data: [], error: null };
  if (colErr) return fail(colErr.message);
  const byId = new Map((cols ?? []).map((c) => [c.id, c]));

  if (statusColumnId) {
    const col = byId.get(statusColumnId);
    if (!col || col.kind !== "status")
      return fail("That status column is not on this board.");
    if (doneOptionIds) {
      const options = (col.settings as { options?: { id?: unknown }[] } | null)
        ?.options;
      const known = new Set(
        Array.isArray(options) ? options.map((o) => String(o.id)) : [],
      );
      if (!doneOptionIds.every((id) => known.has(id)))
        return fail("A done option is not an option of that status column.");
    }
  }
  const wrongKind = (id: string | null, kind: string) =>
    id !== null && byId.get(id)?.kind !== kind;
  if (wrongKind(dueColumnId, "date"))
    return fail("The due date must be a date column on this board.");
  if (wrongKind(startColumnId, "date"))
    return fail("The start date must be a date column on this board.");
  if (wrongKind(ownerColumnId, "people"))
    return fail("The owner must be a People column on this board.");
  if (wrongKind(supportColumnId, "people"))
    return fail("Support must be a People column on this board.");

  if (
    startColumnId &&
    !dueColumnId &&
    startColumnId === guessDueColumn(cols ?? [])?.id
  )
    return fail("Start date and due date need different columns.");

  const { data, error } = await supabase
    .from("boards")
    .update({
      work_status_column_id: statusColumnId,
      work_done_option_ids: doneOptionIds,
      work_due_column_id: dueColumnId,
      work_owner_column_id: ownerColumnId,
      work_support_column_id: supportColumnId,
      work_start_column_id: startColumnId,
    })
    .eq("id", boardId)
    .select("id")
    .maybeSingle();
  if (error) return fail(error.message);
  if (!data) return fail("Board not found, or you cannot edit it.");

  // My Work and Workload are the server-rendered readers. The board
  // route is deliberately not revalidated: the board view reads from the
  // client cache, and the header overlays the saved values locally.
  revalidatePath("/my-work");
  revalidatePath("/workload");
  return { ok: true, data: undefined };
}
