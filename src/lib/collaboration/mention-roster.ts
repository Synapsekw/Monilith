import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrgMember } from "@/lib/boards/queries";
import { typedRpc } from "@/lib/supabase/typed-rpc";
import type { Database } from "@/types/database.types";

const PAGE_SIZE = 500;

/**
 * Active people who can read this board. Use the viewer's client: the RPC
 * checks auth.uid() and covers the creator, direct grants and folder grants.
 * Page board readers independently of the capped org roster, so an eligible
 * person in a large org is still available to the picker.
 */
export async function listMentionableMembers(
  supabase: SupabaseClient<Database>,
  boardId: string,
): Promise<OrgMember[]> {
  const members: OrgMember[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await typedRpc(
      supabase,
      "board_mentionable_users",
      {
        p_board_id: boardId,
      },
    )
      .order("user_id")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error || !data) return [];
    for (const row of data) {
      members.push({
        userId: row.user_id,
        fullName: row.full_name,
        email: row.email,
        avatarUrl: row.avatar_url,
      });
    }
    if (data.length < PAGE_SIZE) return members;
  }
}

/** Recheck only the submitted IDs (at most 20), using the posting session. */
export async function listMentionableUserIds(
  supabase: SupabaseClient<Database>,
  boardId: string,
  candidateIds: string[],
): Promise<string[]> {
  if (candidateIds.length === 0) return [];
  const { data, error } = await typedRpc(supabase, "board_mentionable_users", {
    p_board_id: boardId,
    p_user_ids: [...new Set(candidateIds)],
  }).select("user_id");
  if (error || !data) return [];
  return data.map((row) => row.user_id);
}
