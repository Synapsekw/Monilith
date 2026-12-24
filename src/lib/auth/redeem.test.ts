import { describe, expect, it, vi } from "vitest";
import { redeemInvitationsForUser } from "./redeem";
import { finishAccountSetup } from "./finish-setup";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

it("retries a failed invitation without ever provisioning the signup org", async () => {
  const user = {
    id: "u1",
    email: "u@example.com",
    app_metadata: {},
    user_metadata: { org_name: "Other" },
  };
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: null, error: { message: "timeout" } })
    .mockResolvedValue({ data: 1, error: null });
  const from = vi.fn(() => ({
    select: () => ({ limit: async () => ({ data: [], error: null }) }),
  }));
  const client = { rpc, from } as never;
  expect(await finishAccountSetup(user, client)).toEqual({
    ok: false,
    reason: "redemption",
  });
  expect(from).not.toHaveBeenCalled();
  expect(await finishAccountSetup(user, client)).toEqual({ ok: true });
  expect(rpc.mock.calls).toEqual([
    ["redeem_invitations"],
    ["redeem_invitations"],
  ]);
});

describe("redeemInvitationsForUser", () => {
  it("returns the RPC count", async () => {
    const supabase = {
      rpc: vi.fn().mockResolvedValue({ data: 2, error: null }),
    } as never;
    expect(await redeemInvitationsForUser(supabase)).toBe(2);
  });
  it("distinguishes a failed RPC from zero invitations", async () => {
    const supabase = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "x" } }),
    } as never;
    expect(await redeemInvitationsForUser(supabase)).toBeNull();
  });

  it.each([null, undefined, "0", -1, 0.5, NaN])(
    "does not interpret an invalid count (%s) as success",
    async (data) => {
      const rpc = vi.fn().mockResolvedValue({ data, error: null });
      expect(await redeemInvitationsForUser({ rpc } as never)).toBeNull();
    },
  );

  it("keeps a genuine zero", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 0, error: null });
    expect(await redeemInvitationsForUser({ rpc } as never)).toBe(0);
  });

  it("can retry after a transport failure", async () => {
    const rpc = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ data: 1, error: null });
    expect(await redeemInvitationsForUser({ rpc } as never)).toBeNull();
    expect(await redeemInvitationsForUser({ rpc } as never)).toBe(1);
  });
});
