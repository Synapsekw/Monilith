import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { previewMarkdown } from "@/lib/boards/markdown";
import type { AppNotification } from "./notifications-cache";

const SNIPPET_LENGTH = 120;

export type MentionPreview = {
  author: string;
  board: string;
  item: string;
  snippet: string;
};

export function mentionTargets(notifications: readonly AppNotification[]) {
  return notifications.flatMap((n) =>
    n.kind === "mention" && n.update_id && n.board_id && n.item_id
      ? [
          {
            id: n.id,
            update: n.update_id,
            board: n.board_id,
            item: n.item_id,
            org: n.org_id,
          },
        ]
      : [],
  );
}

/**
 * A notification can outlive board access. Resolve the visible updates and
 * their authors under the viewer's RLS, never from a stored payload. Both
 * reads are primary-key batches bounded by the bell's notification window.
 */
export async function fetchMentionPreviews(
  supabase: SupabaseClient<Database>,
  targets: ReturnType<typeof mentionTargets>,
): Promise<Record<string, MentionPreview>> {
  const { data } = await supabase
    .from("item_updates")
    .select(
      "id, org_id, author_id, body_text, boards!inner(id, name), items!inner(id, name)",
    )
    .in("id", [...new Set(targets.map((t) => t.update))]);

  const updates = new Map(data?.map((u) => [u.id, u]));
  const visible = targets.flatMap((t) => {
    const update = updates.get(t.update);
    if (
      update?.org_id !== t.org ||
      update.boards?.id !== t.board ||
      update.items?.id !== t.item
    )
      return [];
    return [{ id: t.id, update }];
  });
  if (!visible.length) return {};

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", [...new Set(visible.map(({ update }) => update.author_id))]);
  const authors = new Map(profiles?.map((p) => [p.id, p]));

  const previews: Record<string, MentionPreview> = {};
  for (const { id, update } of visible) {
    const profile = authors.get(update.author_id);
    previews[id] = {
      author:
        profile?.full_name?.trim() ||
        profile?.email?.split("@")[0]?.trim() ||
        "Someone",
      board: update.boards.name,
      item: update.items.name,
      snippet: previewMarkdown(update.body_text, SNIPPET_LENGTH),
    };
  }
  return previews;
}
