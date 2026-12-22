import { beforeEach, describe, expect, it, vi } from "vitest";
import { markItemMentionsRead } from "./notification-actions";

const from = vi.fn();
const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from }),
}));
vi.mock("@/lib/auth/session", () => ({ getUser: () => getUser() }));

const itemId = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const input = { itemId, notificationIds: [id] };

beforeEach(() => {
  from.mockReset();
  getUser.mockReset().mockResolvedValue({ id: "viewer" });
});

describe("markItemMentionsRead", () => {
  it("only updates this recipient's unread mentions with the specified item and notification ids", async () => {
    const query = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      error: null,
    };
    from.mockReturnValue(query);
    expect((await markItemMentionsRead(input)).ok).toBe(true);
    expect(from).toHaveBeenCalledWith("notifications");
    expect(query.update).toHaveBeenCalledWith({ read_at: expect.any(String) });
    expect(query.eq).toHaveBeenCalledWith("recipient_id", "viewer");
    expect(query.eq).toHaveBeenCalledWith("item_id", itemId);
    expect(query.eq).toHaveBeenCalledWith("kind", "mention");
    expect(query.in).toHaveBeenCalledWith("id", [id]);
    expect(query.is).toHaveBeenCalledWith("read_at", null);
  });

  it("rejects malformed, empty, oversized and unauthenticated writes", async () => {
    for (const invalid of [
      { ...input, itemId: "invalid" },
      { ...input, notificationIds: ["invalid"] },
      { ...input, notificationIds: [] },
      { ...input, notificationIds: Array(31).fill(id) },
    ]) {
      expect((await markItemMentionsRead(invalid)).ok).toBe(false);
    }
    getUser.mockResolvedValue(null);
    expect((await markItemMentionsRead(input)).ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });
});
