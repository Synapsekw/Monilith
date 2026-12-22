import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { previewMarkdown } from "@/lib/boards/markdown";
import { mentionName } from "./mentions";
import { postedMentions } from "./mention-ranges";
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
            recipient: n.recipient_id,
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
      "id, org_id, author_id, body_text, mentions:body->mentions, boards!inner(id, name), items!inner(id, name)",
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
    return [{ id: t.id, update, recipient: t.recipient }];
  });
  if (!visible.length) return {};

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", [
      ...new Set(
        visible.flatMap(({ update, recipient }) => [
          update.author_id,
          recipient,
        ]),
      ),
    ]);
  const people = new Map(profiles?.map((p) => [p.id, p]));

  const previews: Record<string, MentionPreview> = {};
  for (const { id, update, recipient } of visible) {
    const profile = people.get(update.author_id);
    const viewer = people.get(recipient);
    let text = update.body_text;
    // Resolve the recipient by id even if they have since replaced an
    // email shortcut. Walk backwards to keep the original offsets valid.
    if (viewer) {
      const spans = postedMentions(text, { mentions: update.mentions }, [
        {
          kind: "user",
          userId: viewer.id,
          fullName: viewer.full_name,
          email: viewer.email,
        },
      ]);
      for (const { start, label, display } of spans.reverse()) {
        if (display && display !== label)
          text =
            text.slice(0, start) + display + text.slice(start + label.length);
      }
    }
    previews[id] = {
      author: mentionName({
        userId: profile?.id,
        fullName: profile?.full_name ?? null,
        email: profile?.email,
      }),
      board: update.boards.name,
      item: update.items.name,
      snippet: previewMarkdown(text, SNIPPET_LENGTH),
    };
  }
  return previews;
}
