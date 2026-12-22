import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { resolveHealth } from "@/lib/dashboards/widget-resolve";

export type BoardCardPerson = {
  id: string;
  name: string;
  avatarUrl: string | null;
};
export type BoardCardStats = {
  total: number;
  done: number;
  overdue: number;
  /** Owner first, then everyone the board is shared with directly. */
  people: BoardCardPerson[];
};

/**
 * How many boards get live numbers on `/boards`. The counts come from one
 * bounded RPC per board, so the fan-out needs a ceiling; boards past it still
 * get a card, without numbers.
 */
export const BOARD_CARD_STATS_LIMIT = 24;

/**
 * Progress, overdue count and people for the cards on `/boards`. The counts
 * reuse `dashboard_health_summary`, the same definition of done and overdue as
 * the dashboards. A board whose counts fail is left out of the result, so its
 * card shows no numbers instead of a false zero.
 */
export async function getBoardCardStats(
  supabase: SupabaseClient<Database>,
  boardIds: string[],
): Promise<Record<string, BoardCardStats>> {
  const ids = boardIds.slice(0, BOARD_CARD_STATS_LIMIT);
  if (ids.length === 0) return {};

  const [counts, people] = await Promise.all([
    Promise.all(ids.map((boardId) => resolveHealth(supabase, { boardId }))),
    getPeople(supabase, ids),
  ]);

  const out: Record<string, BoardCardStats> = {};
  ids.forEach((id, i) => {
    const health = counts[i];
    if (!health.ok) return;
    out[id] = {
      total: health.counts.totalItems,
      done: health.counts.doneItems,
      overdue: health.counts.overdueItems,
      people: people.get(id) ?? [],
    };
  });
  return out;
}

/** Faces are decoration: a failed read here means no faces, not no page. */
async function getPeople(
  supabase: SupabaseClient<Database>,
  ids: string[],
): Promise<Map<string, BoardCardPerson[]>> {
  const { data: boards } = await supabase
    .from("boards")
    .select("id, created_by, board_members(user_id)")
    .in("id", ids);
  const byBoard = new Map(
    (boards ?? []).map((b) => [
      b.id,
      [
        ...new Set([
          b.created_by,
          ...(b.board_members ?? []).map((m) => m.user_id),
        ]),
      ],
    ]),
  );
  const userIds = [...new Set([...byBoard.values()].flat())];
  if (userIds.length === 0) return new Map();
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url")
    .in("id", userIds);
  const byId = new Map(
    (profiles ?? []).map((p) => [
      p.id,
      {
        id: p.id,
        name: p.full_name?.trim() || "Unnamed member",
        avatarUrl: p.avatar_url,
      },
    ]),
  );
  return new Map(
    [...byBoard].map(([id, users]) => [
      id,
      users.flatMap((u) => byId.get(u) ?? []),
    ]),
  );
}
