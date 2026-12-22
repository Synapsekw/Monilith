"use server";

import { z } from "zod";
import { type ActionResult, fail } from "@/lib/actions/result";
import { createClient } from "@/lib/supabase/server";
import { typedRpc } from "@/lib/supabase/typed-rpc";

const readSchema = z.object({
  itemId: z.string().uuid(),
  updateId: z.string().uuid(),
});

export async function markItemUpdatesRead(input: {
  itemId: string;
  updateId: string;
}): Promise<ActionResult> {
  const parsed = readSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid item or update.");
  const { data, error } = await typedRpc(
    await createClient(),
    "mark_item_updates_read",
    {
      p_item_id: parsed.data.itemId,
      p_update_id: parsed.data.updateId,
    },
  );
  if (error || !data) return fail("Could not mark these updates as read.");
  return { ok: true, data: undefined };
}
