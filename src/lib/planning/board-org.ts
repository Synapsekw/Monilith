import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * Why these boards cannot count towards something `orgId` owns, or null when
 * they all can. The RPCs only ask whether the caller can read each board, so
 * someone in two organizations could attach a board their colleagues never see.
 */
export async function boardsRefusal(
  supabase: SupabaseClient<Database>,
  orgId: string,
  boardIds: string[],
): Promise<string | null> {
  const ids = [...new Set(boardIds)];
  if (ids.length === 0) return null;
  const { data, error } = await supabase
    .from("boards")
    .select("id, org_id")
    .in("id", ids);
  if (error) return error.message;
  if ((data ?? []).some((b) => b.org_id !== orgId))
    return "A board from another organization cannot be used here.";
  if ((data ?? []).length < ids.length)
    return "This includes a board you cannot open. Someone who can open every board has to make this change.";
  return null;
}
