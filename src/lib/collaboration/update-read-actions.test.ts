import { beforeEach, it, expect, vi } from "vitest";
import { markItemUpdatesRead } from "./update-read-actions";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));
const itemId = "ed13cede-abad-4c93-87c3-dcd06e502da0";
const updateId = "ed13cede-abad-4c93-87c3-dcd06e502da1";
beforeEach(() => rpc.mockReset());
it("rejects invalid or optimistic ids before writing", async () => {
  expect(
    (await markItemUpdatesRead({ itemId, updateId: "optimistic-id" })).ok,
  ).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("marks only through the provided update, without trusting a user or timestamp from the client", async () => {
  rpc.mockResolvedValue({ data: true, error: null });
  expect((await markItemUpdatesRead({ itemId, updateId })).ok).toBe(true);
  expect(rpc).toHaveBeenCalledWith("mark_item_updates_read", {
    p_item_id: itemId,
    p_update_id: updateId,
  });
});
it("does not report a read for a deleted, hidden or unrelated update", async () => {
  rpc.mockResolvedValue({ data: false, error: null });
  expect((await markItemUpdatesRead({ itemId, updateId })).ok).toBe(false);
});
