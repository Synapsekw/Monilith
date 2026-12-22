import { describe, expect, it, vi } from "vitest";
import { BOARD_CARD_STATS_LIMIT, getBoardCardStats } from "./board-cards";

function client({ failFor }: { failFor?: string } = {}) {
  const rpc = vi.fn(async (_fn: string, a: { p_board_id: string }) =>
    a.p_board_id === failFor
      ? { data: null, error: { message: "nope" } }
      : {
          data: [{ total_items: 4, done_items: 1, overdue_items: 2 }],
          error: null,
        },
  );
  const inIds = vi.fn();
  const from = vi.fn((table: string) => ({
    select: () => ({
      in: async (_col: string, ids: string[]) => {
        inIds(table, ids);
        return table === "boards"
          ? {
              data: ids.map((id) => ({
                id,
                created_by: "u1",
                board_members: [{ user_id: "u2" }, { user_id: "u1" }],
              })),
              error: null,
            }
          : {
              data: [
                { id: "u1", full_name: "Ana", avatar_url: null },
                { id: "u2", full_name: null, avatar_url: null },
              ],
              error: null,
            };
      },
    }),
  }));
  return { db: { rpc, from } as never, rpc, inIds };
}

describe("getBoardCardStats", () => {
  it("returns counts and each person once, owner first", async () => {
    const { db } = client();
    const stats = await getBoardCardStats(db, ["b1"]);
    expect(stats.b1).toEqual({
      total: 4,
      done: 1,
      overdue: 2,
      people: [
        { id: "u1", name: "Ana", avatarUrl: null },
        { id: "u2", name: "Unnamed member", avatarUrl: null },
      ],
    });
  });

  it("leaves out a board whose counts failed instead of showing zeros", async () => {
    const { db } = client({ failFor: "b1" });
    const stats = await getBoardCardStats(db, ["b1", "b2"]);
    expect(stats.b1).toBeUndefined();
    expect(stats.b2?.total).toBe(4);
  });

  it("is bounded, and reads nothing for no boards", async () => {
    const { db, rpc, inIds } = client();
    await getBoardCardStats(
      db,
      Array.from({ length: 60 }, (_, i) => `b${i}`),
    );
    expect(rpc).toHaveBeenCalledTimes(BOARD_CARD_STATS_LIMIT);
    rpc.mockClear();
    inIds.mockClear();
    expect(await getBoardCardStats(db, [])).toEqual({});
    expect(rpc).not.toHaveBeenCalled();
    expect(inIds).not.toHaveBeenCalled();
  });
});
