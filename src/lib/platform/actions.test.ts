import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const getUser = vi.fn();
const resetPasswordForEmail = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc,
    auth: { getUser, resetPasswordForEmail },
  }),
}));

const getUserById = vi.fn();
const createUser = vi.fn();
const updateUserById = vi.fn();
const deleteUser = vi.fn();
const svcInsert = vi.fn();
const svcUpsert = vi.fn();
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    auth: { admin: { createUser, getUserById, updateUserById, deleteUser } },
    from: () => ({ insert: svcInsert, upsert: svcUpsert }),
  }),
}));

const isPlatformAdmin = vi.fn();
vi.mock("./guard", () => ({ isPlatformAdmin: () => isPlatformAdmin() }));
const updateTag = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: (tag: string) => updateTag(tag),
}));

import {
  platformCreateUser,
  platformResetUserPassword,
  platformSetUserPassword,
  platformDeleteUser,
  platformSetOrgRole,
  setOrgAiPlan,
} from "./actions";

const actor = "00000000-0000-4000-8000-000000000000";
const target = "11111111-1111-4111-8111-111111111111";
const orgUuid = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  rpc.mockReset();
  getUser.mockReset().mockResolvedValue({ data: { user: { id: actor } } });
  resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
  getUserById.mockReset().mockResolvedValue({
    data: {
      user: {
        id: target,
        email: "t@example.com",
        email_confirmed_at: "2026-10-12",
        app_metadata: { x: 1 },
      },
    },
    error: null,
  });
  updateUserById
    .mockReset()
    .mockResolvedValue({ data: { user: {} }, error: null });
  createUser.mockReset().mockResolvedValue({
    data: { user: { id: target, email: "t@example.com" } },
    error: null,
  });
  deleteUser.mockReset().mockResolvedValue({ error: null });
  svcInsert.mockReset().mockResolvedValue({ error: null });
  svcUpsert.mockReset().mockResolvedValue({ error: null });
  isPlatformAdmin.mockReset().mockResolvedValue(true);
  updateTag.mockReset();
});

describe("platformSetOrgRole", () => {
  it("updates the target's org-admin tag on success", async () => {
    rpc.mockResolvedValue({ error: null });
    const r = await platformSetOrgRole({
      orgId: orgUuid,
      userId: target,
      role: "admin",
    });
    expect(r.ok).toBe(true);
    expect(updateTag).toHaveBeenCalledWith(
      `org-admin:user:${target}:org:${orgUuid}`,
    );
  });
});

describe("authorization", () => {
  it("rejects a non-admin caller", async () => {
    isPlatformAdmin.mockResolvedValue(false);
    const r = await platformResetUserPassword({ userId: target });
    expect(r.ok).toBe(false);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("platformResetUserPassword", () => {
  it("sends the reset email and audits", async () => {
    const r = await platformResetUserPassword({ userId: target });
    expect(r.ok).toBe(true);
    expect(resetPasswordForEmail).toHaveBeenCalledWith("t@example.com");
    expect(svcInsert).toHaveBeenCalled();
  });
});

describe("platformCreateUser", () => {
  const input = { email: " T@Example.com ", password: " temporary 1 " };

  it("creates a confirmed, approved account with a temporary password, without accepting arbitrary privileges", async () => {
    const result = await platformCreateUser({
      ...input,
      role: "owner",
      app_metadata: { must_change_password: false },
    });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(createUser).toHaveBeenCalledWith({
      email: "t@example.com",
      password: " temporary 1 ",
      email_confirm: true,
      app_metadata: { must_change_password: true, pre_approved: true },
    });
    expect(svcInsert).toHaveBeenCalledWith({
      org_id: null,
      actor_id: actor,
      actor_kind: "platform",
      action: "platform.user_created",
      target_user_id: target,
      target_email: "t@example.com",
      metadata: { email_confirmed: true },
    });
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it.each([{ email: "bad" }, { password: "short" }, { password: "        " }])(
    "rejects invalid input %o before contacting auth",
    async (invalid) => {
      expect((await platformCreateUser({ ...input, ...invalid })).ok).toBe(
        false,
      );
      expect(createUser).not.toHaveBeenCalled();
    },
  );

  it("denies signed-out callers, non-admins and admins awaiting a password change", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } });
    expect((await platformCreateUser(input)).ok).toBe(false);
    isPlatformAdmin.mockResolvedValueOnce(false);
    expect((await platformCreateUser(input)).ok).toBe(false);
    getUser.mockResolvedValueOnce({
      data: {
        user: { id: actor, app_metadata: { must_change_password: true } },
      },
    });
    expect((await platformCreateUser(input)).ok).toBe(false);
    expect(createUser).not.toHaveBeenCalled();
    expect(svcInsert).not.toHaveBeenCalled();
  });

  it.each(["email_exists", "user_already_exists"])(
    "never overwrites an existing account on %s",
    async (code) => {
      createUser.mockResolvedValue({
        data: { user: null },
        error: { code, message: input.password },
      });
      expect(await platformCreateUser(input)).toEqual({
        ok: false,
        error: expect.stringMatching(/already.*temporary password/i),
      });
      expect(updateUserById).not.toHaveBeenCalled();
      expect(svcInsert).not.toHaveBeenCalled();
    },
  );

  it("does not return provider details or audit an unsuccessful creation", async () => {
    createUser.mockResolvedValue({
      data: { user: null },
      error: { message: input.password },
    });
    const result = await platformCreateUser(input);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(input.password);
    expect(svcInsert).not.toHaveBeenCalled();
  });
});

describe("platformSetUserPassword", () => {
  it("denies non-admin confirmation before reading the target", async () => {
    isPlatformAdmin.mockResolvedValue(false);
    const result = await platformSetUserPassword({
      userId: target,
      password: "new temporary",
      verifiedEmail: "t@example.com",
    });
    expect(result.ok).toBe(false);
    expect(getUserById).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  const unconfirmed = {
    id: target,
    email: "t@example.com",
    app_metadata: { x: 1 },
  };
  const input = { userId: target, password: "new temporary" };

  it("only confirms an unconfirmed email when the admin explicitly verifies that address", async () => {
    getUserById.mockResolvedValue({ data: { user: unconfirmed }, error: null });
    for (const verifiedEmail of [undefined, "other@example.com"]) {
      expect(
        (await platformSetUserPassword({ ...input, verifiedEmail })).ok,
      ).toBe(false);
    }
    expect(updateUserById).not.toHaveBeenCalled();
    expect(svcInsert).not.toHaveBeenCalled();
    expect(
      (
        await platformSetUserPassword({
          ...input,
          verifiedEmail: "t@example.com",
        })
      ).ok,
    ).toBe(true);
    expect(updateUserById).toHaveBeenCalledWith(target, {
      password: input.password,
      email_confirm: true,
      app_metadata: { x: 1, must_change_password: true },
    });
    expect(svcInsert).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: { email_confirmed: true } }),
    );
    expect(svcUpsert).not.toHaveBeenCalled();
  });

  it("does not change a different email, even if it has since been confirmed", async () => {
    const result = await platformSetUserPassword({
      ...input,
      verifiedEmail: "other@example.com",
    });
    expect(result.ok).toBe(false);
    expect(updateUserById).not.toHaveBeenCalled();
  });
  it("rejects a too-short password before any service call", async () => {
    const r = await platformSetUserPassword({
      userId: target,
      password: "short",
    });
    expect(r.ok).toBe(false);
    expect(updateUserById).not.toHaveBeenCalled();
  });
  it("sets the password and flags must_change_password, preserving metadata", async () => {
    const r = await platformSetUserPassword({
      userId: target,
      password: "longenough1",
    });
    expect(r.ok).toBe(true);
    expect(updateUserById).toHaveBeenCalledWith(target, {
      password: "longenough1",
      app_metadata: { x: 1, must_change_password: true },
    });
  });
});

describe("setOrgAiPlan", () => {
  it("rejects a non-admin caller without upserting", async () => {
    isPlatformAdmin.mockResolvedValue(false);
    const r = await setOrgAiPlan({
      orgId: orgUuid,
      tier: "pulse",
      monthlyCreditLimit: 5000,
    });
    expect(r.ok).toBe(false);
    expect(svcUpsert).not.toHaveBeenCalled();
  });

  it("upserts the entitlements for a platform admin (mode untouched)", async () => {
    const r = await setOrgAiPlan({
      orgId: orgUuid,
      tier: "pulse",
      monthlyCreditLimit: 5000,
    });
    expect(r.ok).toBe(true);
    expect(svcUpsert).toHaveBeenCalledWith(
      {
        org_id: orgUuid,
        tier: "pulse",
        monthly_credit_limit: 5000,
        updated_by: actor,
      },
      { onConflict: "org_id" },
    );
  });

  it("rejects an invalid tier without upserting", async () => {
    const r = await setOrgAiPlan({
      orgId: orgUuid,
      tier: "unlimited",
      monthlyCreditLimit: 5000,
    });
    expect(r.ok).toBe(false);
    expect(svcUpsert).not.toHaveBeenCalled();
  });
});

describe("platformDeleteUser", () => {
  it("blocks when the user is the sole owner of an org", async () => {
    rpc.mockResolvedValue({
      data: [{ org_id: "o1", org_name: "Acme" }],
      error: null,
    });
    const r = await platformDeleteUser({ userId: target });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("Acme");
    expect(deleteUser).not.toHaveBeenCalled();
  });
  it("deletes when no sole-owned orgs, auditing before deletion", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const r = await platformDeleteUser({ userId: target });
    expect(r.ok).toBe(true);
    expect(svcInsert).toHaveBeenCalled();
    expect(deleteUser).toHaveBeenCalledWith(target);
  });
  it("refuses self-deletion", async () => {
    const r = await platformDeleteUser({ userId: actor });
    expect(r.ok).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
  });
});
