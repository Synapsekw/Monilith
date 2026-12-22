import { describe, expect, it, vi } from "vitest";
import { listMentionableMembers } from "./mention-roster";

const profile = {
  user_id: "u1",
  full_name: "Ana",
  email: "ana@example.test",
  avatar_url: "avatar.png",
};

describe("listMentionableMembers", () => {
  it("pages through board readers beyond the org picker cap with a stable order", async () => {
    const rows = [
      profile,
      ...Array.from({ length: 1100 }, (_, index) => ({
        user_id: `user-${index}`,
        full_name: null,
        email: null,
        avatar_url: null,
      })),
    ];
    const range = vi.fn(async (from: number, to: number) => ({
      data: rows.slice(from, to + 1),
      error: null,
    }));
    const order = vi.fn(() => ({ range }));
    const rpc = vi.fn(() => ({ order }));

    const members = await listMentionableMembers({ rpc } as never, "board");
    expect(rpc).toHaveBeenCalledWith("board_mentionable_users", {
      p_board_id: "board",
    });
    expect(order).toHaveBeenCalledWith("user_id");
    expect(range.mock.calls.length).toBeGreaterThan(1);
    expect(members).toHaveLength(1101);
    expect(members[0]).toEqual({
      userId: "u1",
      fullName: "Ana",
      email: "ana@example.test",
      avatarUrl: "avatar.png",
    });
    expect(members.at(-1)).toEqual({
      userId: "user-1099",
      fullName: null,
      email: null,
      avatarUrl: null,
    });
  });

  it("does not fall back to the org roster when the board read fails", async () => {
    const rpc = () => ({
      order: () => ({
        range: async () => ({ data: null, error: { message: "inaccessible" } }),
      }),
    });
    expect(await listMentionableMembers({ rpc } as never, "board")).toEqual([]);
  });
});
