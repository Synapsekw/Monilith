"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/actions/result";
import { getUser } from "@/lib/auth/session";
import {
  markItemDoneCore,
  setItemDueDateCore,
  setItemStatusCore,
  undoCellCore,
  type CellUndo,
} from "@/lib/focus/row-actions-core";
import { createClient } from "@/lib/supabase/server";
import { getMyWorkPageCore, getMyWorkScope } from "./queries";
import { workViewSchema, type WorkPage, type WorkView } from "./view";

const loadSchema = z.object({
  view: workViewSchema,
  offset: z.int().min(0).max(100_000),
});
const itemSchema = z.object({ itemId: z.uuid() });
const statusSchema = itemSchema.extend({
  optionId: z.string().min(1).max(200),
});
const dueSchema = itemSchema.extend({
  dueDate: z.iso.date("Expected a date.").nullable(),
});
const undoSchema = itemSchema.extend({
  columnId: z.uuid(),
  previous: z.json(),
  written: z.json(),
});

/** One page of the list. A read: it changes nothing and revalidates nothing. */
export async function loadMyWork(input: {
  view: WorkView;
  offset: number;
}): Promise<ActionResult<WorkPage>> {
  const parsed = loadSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { user, org, today } = await getMyWorkScope();
  if (!user || !org) return fail("Sign in to continue.");
  return getMyWorkPageCore(await createClient(), {
    orgId: org.id,
    today,
    ...parsed.data,
  });
}

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Parse, sign-in check, write, then revalidate My Work only: its fresh render
 * comes back in the same response (see the rule in @/lib/focus/actions).
 */
async function write<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  run: (
    supabase: Client,
    data: z.infer<S>,
    actorId: string,
  ) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const user = await getUser();
  if (!user) return fail("Sign in to continue.");
  const res = await run(await createClient(), parsed.data, user.id);
  if (res.ok) revalidatePath("/my-work");
  return res;
}

export async function markMyWorkDone(input: {
  itemId: string;
}): Promise<ActionResult<{ optionLabel: string; undo: CellUndo }>> {
  return write(itemSchema, input, markItemDoneCore);
}

export async function setMyWorkStatus(input: {
  itemId: string;
  optionId: string;
}): Promise<ActionResult<{ optionLabel: string; undo: CellUndo }>> {
  return write(statusSchema, input, setItemStatusCore);
}

/** Change the due date, or clear it with null. */
export async function setMyWorkDueDate(input: {
  itemId: string;
  dueDate: string | null;
}): Promise<ActionResult<{ dueDate: string | null; undo: CellUndo }>> {
  return write(dueSchema, input, setItemDueDateCore);
}

export async function undoMyWorkChange(input: CellUndo): Promise<ActionResult> {
  return write(undoSchema, input, undoCellCore);
}
