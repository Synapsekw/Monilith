import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { typedRpc } from "@/lib/supabase/typed-rpc";

export const VIEW_ONLY_ERROR =
  "This account can only view this board, so it can't be changed.";
export const ACCESS_CHECK_FAILED_ERROR =
  "Couldn't check access for this change. Please try again.";

/**
 * Why the client's account may not change this board, or null when it may.
 * `can_edit_board` is the same function every board policy calls, so this
 * answer cannot drift from what the database enforces. Asking first matters
 * because an RLS-filtered update matches zero rows WITHOUT an error, and some
 * cores then report a change that never happened. Fails closed.
 */
export async function boardEditRefusal(
  supabase: SupabaseClient<Database>,
  boardId: string,
): Promise<string | null> {
  const { data, error } = await typedRpc(supabase, "can_edit_board", {
    p_board_id: boardId,
  });
  if (error) return ACCESS_CHECK_FAILED_ERROR;
  return data === true ? null : VIEW_ONLY_ERROR;
}
