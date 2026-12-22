"use server";

import * as z from "zod";
import { fail, type ActionResult } from "@/lib/actions/result";
import { getUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { NOTIFICATIONS_LIMIT } from "./notifications-cache";

const markItemMentionsReadSchema = z.object({
  itemId: z.uuid(),
  notificationIds: z.array(z.uuid()).min(1).max(NOTIFICATIONS_LIMIT),
});

/** Only the visible mentions, even if a new one arrives during the write. */
export async function markItemMentionsRead(
  input: z.infer<typeof markItemMentionsReadSchema>,
): Promise<ActionResult> {
  const parsed = markItemMentionsReadSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid mention selection.");

  const user = await getUser();
  if (!user) return fail("Not authenticated.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", user.id)
    .eq("item_id", parsed.data.itemId)
    .eq("kind", "mention")
    .in("id", parsed.data.notificationIds)
    .is("read_at", null);
  if (error) return fail(error.message);
  return { ok: true, data: undefined };
}
