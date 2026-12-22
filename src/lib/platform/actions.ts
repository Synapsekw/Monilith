"use server";
import { revalidatePath, updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { approvalTag, orgAdminTag } from "@/lib/cache/tags";
import { isPlatformAdmin } from "./guard";
import {
  platformSetOrgRoleSchema,
  platformUserTargetSchema,
  platformCreateUserSchema,
  platformSetPasswordSchema,
  setOrgAiPlanSchema,
} from "@/lib/validations/admin";
import { fail, type ActionResult } from "@/lib/actions/result";

const ok = (): ActionResult => ({ ok: true, data: undefined });

const BAN_FOREVER = "876000h"; // ~100 years

export async function platformSetOrgRole(
  input: unknown,
): Promise<ActionResult> {
  const parsed = platformSetOrgRoleSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  if (!(await isPlatformAdmin())) return fail("Not authorized.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_set_org_role", {
    p_org_id: parsed.data.orgId,
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) {
    if (/last owner/i.test(error.message))
      return fail("Can't demote the last owner.");
    return fail("Could not change that role.");
  }
  updateTag(orgAdminTag(parsed.data.userId, parsed.data.orgId));
  revalidatePath(`/admin/organizations/${parsed.data.orgId}`);
  return ok();
}

/**
 * Platform-set an org's AI plan: the operator-controlled entitlement (tier +
 * monthly credit ceiling). Writes go through the SERVICE client — platform
 * admins are not necessarily org members, so RLS would hide the row. Deliberately
 * does NOT touch `ai_mode`: the operator grants the allowance; the org's own
 * admins choose how (if at all) to spend it.
 */
export async function setOrgAiPlan(input: unknown): Promise<ActionResult> {
  const parsed = setOrgAiPlanSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const {
    data: { user: actor },
  } = await supabase.auth.getUser();
  if (!actor) return fail("Not authenticated.");
  if (!(await isPlatformAdmin())) return fail("Not authorized.");

  const svc = createServiceClient();
  const { error } = await svc.from("org_ai_settings").upsert(
    {
      org_id: parsed.data.orgId,
      tier: parsed.data.tier,
      monthly_credit_limit: parsed.data.monthlyCreditLimit,
      updated_by: actor.id,
    },
    { onConflict: "org_id" },
  );
  if (error) return fail("Could not update the AI plan.");
  revalidatePath(`/admin/organizations/${parsed.data.orgId}`);
  return ok();
}

async function setUserBan(
  input: unknown,
  ban: boolean,
  action: string,
): Promise<ActionResult> {
  const parsed = platformUserTargetSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const {
    data: { user: actor },
  } = await supabase.auth.getUser();
  if (!actor) return fail("Not authenticated.");
  if (!(await isPlatformAdmin())) return fail("Not authorized.");
  const svc = createServiceClient();
  const { data: updated, error } = await svc.auth.admin.updateUserById(
    parsed.data.userId,
    { ban_duration: ban ? BAN_FOREVER : "none" },
  );
  if (error)
    return fail(
      ban ? "Could not deactivate user." : "Could not reactivate user.",
    );
  await svc.from("admin_audit_log").insert({
    org_id: null,
    actor_id: actor.id,
    actor_kind: "platform",
    action,
    target_user_id: parsed.data.userId,
    // Record the email so the platform audit feed shows the subject (the feed
    // renders target_email).
    target_email: updated.user?.email ?? null,
    metadata: {},
  });
  revalidatePath("/admin");
  return ok();
}

// Server Actions in a "use server" module must be async function declarations
// (Turbopack rejects const-assigned arrow exports). Keep these as thin async
// wrappers around the shared setUserBan helper.
export async function platformDeactivateUser(
  input: unknown,
): Promise<ActionResult> {
  return setUserBan(input, true, "platform.user_deactivated");
}

export async function platformReactivateUser(
  input: unknown,
): Promise<ActionResult> {
  return setUserBan(input, false, "platform.user_reactivated");
}

/**
 * Record a platform admin's decision on a new account. Order is load-bearing:
 * validate → actor → platform-admin check → self-reject refusal → THEN the
 * first service-client call, so a non-admin causes zero reads and writes.
 * `account_approvals` is service-role only, hence the service client. Approve
 * is an upsert on `user_id` (a missing row counts as pending, so deciding an
 * account that has none must create it). Reject is a guarded UPDATE
 * (`status <> 'approved'`) with an insert fallback for a missing row.
 */
async function setApproval(
  input: unknown,
  status: "approved" | "rejected",
  action: string,
): Promise<ActionResult> {
  const parsed = platformUserTargetSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const {
    data: { user: actor },
  } = await supabase.auth.getUser();
  if (!actor) return fail("Not authenticated.");
  if (!(await isPlatformAdmin())) return fail("Not authorized.");
  if (status === "rejected" && actor.id === parsed.data.userId)
    return fail("You can't reject your own account.");

  const svc = createServiceClient();
  const decision = {
    status,
    decided_at: new Date().toISOString(),
    decided_by: actor.id,
  };
  const failure =
    status === "approved"
      ? "Could not approve that account."
      : "Could not reject that account.";

  if (status === "approved") {
    const { error } = await svc
      .from("account_approvals")
      .upsert(
        { user_id: parsed.data.userId, ...decision },
        { onConflict: "user_id" },
      );
    if (error) return fail(failure);
  } else {
    // Rejecting only stops NEW memberships (the database rule), so for an
    // account that is already approved it would be a false promise: refuse and
    // point at the action that really removes access. The guard is part of the
    // UPDATE itself (`status <> 'approved'`), so an approval that lands between
    // a read and a write cannot be overwritten.
    const { data: updated, error: updateError } = await svc
      .from("account_approvals")
      .update(decision)
      .eq("user_id", parsed.data.userId)
      .neq("status", "approved")
      .select("user_id");
    if (updateError) return fail(failure);
    if (!updated || updated.length === 0) {
      // Nothing updated: the row is approved, or there is no row yet.
      const { data: current, error: readError } = await svc
        .from("account_approvals")
        .select("status")
        .eq("user_id", parsed.data.userId)
        .maybeSingle();
      if (readError) return fail(failure);
      if (current?.status === "approved")
        return fail(
          "This account is already approved. Use Deactivate to remove its access.",
        );
      if (current) return fail(failure);
      // No row (a missing row counts as pending): record the rejection.
      const { error: insertError } = await svc
        .from("account_approvals")
        .insert({ user_id: parsed.data.userId, ...decision });
      if (insertError) return fail(failure);
    }
  }

  const { data: target } = await svc.auth.admin.getUserById(parsed.data.userId);
  const { error: auditErr } = await svc.from("admin_audit_log").insert({
    org_id: null,
    actor_id: actor.id,
    actor_kind: "platform",
    action,
    target_user_id: parsed.data.userId,
    target_email: target?.user?.email ?? null,
    metadata: {},
  });
  // The decision is already saved: report the failed audit, don't undo it.
  if (auditErr)
    console.error("[setApproval] audit-log insert failed (compliance)", {
      action,
      targetUserId: parsed.data.userId,
      error: auditErr.message,
    });
  // The account's cached status read is tagged; expire it now so the person's
  // next request sees the decision (read-your-own-writes, Server Action only).
  updateTag(approvalTag(parsed.data.userId));
  revalidatePath("/admin");
  return ok();
}

export async function platformApproveUser(
  input: unknown,
): Promise<ActionResult> {
  return setApproval(input, "approved", "platform.user_approved");
}

export async function platformRejectUser(
  input: unknown,
): Promise<ActionResult> {
  return setApproval(input, "rejected", "platform.user_rejected");
}

/** Auth-plane: send the target user a Supabase password-recovery email. */
export async function platformResetUserPassword(
  input: unknown,
): Promise<ActionResult> {
  const parsed = platformUserTargetSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const {
    data: { user: actor },
  } = await supabase.auth.getUser();
  if (!actor) return fail("Not authenticated.");
  if (!(await isPlatformAdmin())) return fail("Not authorized.");

  const svc = createServiceClient();
  const { data: target, error: lookErr } = await svc.auth.admin.getUserById(
    parsed.data.userId,
  );
  if (lookErr || !target.user?.email) return fail("Could not find that user.");

  const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
    target.user.email,
  );
  if (resetErr) return fail("Could not send the reset email.");

  await svc.from("admin_audit_log").insert({
    org_id: null,
    actor_id: actor.id,
    actor_kind: "platform",
    action: "platform.user_password_reset",
    target_user_id: parsed.data.userId,
    target_email: target.user.email,
    metadata: {},
  });
  revalidatePath("/admin/users");
  return ok();
}

/** Auth has already committed. Report audit failures without logging credentials
 * or telling the operator to retry a successful password change. */
async function auditTemporaryPasswordChange(
  svc: ReturnType<typeof createServiceClient>,
  actorId: string,
  target: { id: string; email?: string },
  action: "platform.user_created" | "platform.user_password_set",
  confirmedEmail: boolean,
) {
  const { error } = await svc.from("admin_audit_log").insert({
    org_id: null,
    actor_id: actorId,
    actor_kind: "platform",
    action,
    target_user_id: target.id,
    target_email: target.email ?? null,
    metadata: confirmedEmail ? { email_confirmed: true } : {},
  });
  if (error) {
    console.error("[platform] audit-log insert failed", {
      action,
      targetUserId: target.id,
      code: error.code,
    });
  }
  revalidatePath("/admin/users");
}

/** Create only. An address collision must never reset someone else's password. */
export async function platformCreateUser(
  input: unknown,
): Promise<ActionResult> {
  const parsed = platformCreateUserSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const {
    data: { user: actor },
  } = await supabase.auth.getUser();
  if (!actor) return fail("Not authenticated.");
  if (actor.app_metadata?.must_change_password || !(await isPlatformAdmin()))
    return fail("Not authorized.");

  const svc = createServiceClient();
  const { data, error } = await svc.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    // handle_new_user reads this admin-only flag on INSERT and approves
    // the account in the same transaction. Onboarding still handles invites.
    app_metadata: { pre_approved: true, must_change_password: true },
  });
  if (error?.code === "email_exists" || error?.code === "user_already_exists") {
    return fail(
      "This email already has an account. Find it in Users and choose Set temporary password.",
    );
  }
  if (error?.code === "weak_password")
    return fail("Choose a stronger temporary password.");
  if (error || !data.user)
    return fail(
      "Could not create the user. Check the email and password and try again.",
    );

  await auditTemporaryPasswordChange(
    svc,
    actor.id,
    data.user,
    "platform.user_created",
    true,
  );
  revalidatePath("/admin");
  return ok();
}

/** Set a temporary password and force a change at next login. */
export async function platformSetUserPassword(
  input: unknown,
): Promise<ActionResult> {
  const parsed = platformSetPasswordSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const {
    data: { user: actor },
  } = await supabase.auth.getUser();
  if (!actor) return fail("Not authenticated.");
  if (actor.app_metadata?.must_change_password || !(await isPlatformAdmin()))
    return fail("Not authorized.");

  const svc = createServiceClient();
  const { data: target, error: lookErr } = await svc.auth.admin.getUserById(
    parsed.data.userId,
  );
  if (lookErr || !target.user) return fail("Could not find that user.");

  const { verifiedEmail } = parsed.data;
  if (verifiedEmail && target.user.email?.toLowerCase() !== verifiedEmail)
    return fail(
      "The account email changed. Refresh Users and check the address.",
    );
  const confirmEmail = !!target.user.email && !target.user.email_confirmed_at;
  if (confirmEmail && !verifiedEmail)
    return fail(
      "This email is unconfirmed. Verify the address with the user, then select the confirmation checkbox.",
    );

  // Merge so we don't clobber existing app_metadata (e.g. provider claims).
  const { error: updErr } = await svc.auth.admin.updateUserById(
    parsed.data.userId,
    {
      password: parsed.data.password,
      ...(confirmEmail ? { email_confirm: true } : {}),
      app_metadata: {
        ...target.user.app_metadata,
        must_change_password: true,
      },
    },
  );
  if (updErr) return fail("Could not set the password.");

  await auditTemporaryPasswordChange(
    svc,
    actor.id,
    target.user,
    "platform.user_password_set",
    confirmEmail,
  );
  return ok();
}

/** Hard-delete a user. Blocked if they're the sole active owner of any org. */
export async function platformDeleteUser(
  input: unknown,
): Promise<ActionResult> {
  const parsed = platformUserTargetSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const {
    data: { user: actor },
  } = await supabase.auth.getUser();
  if (!actor) return fail("Not authenticated.");
  if (!(await isPlatformAdmin())) return fail("Not authorized.");
  if (actor.id === parsed.data.userId)
    return fail("You can't delete your own account.");

  const { data: soleOrgs, error: checkErr } = await supabase.rpc(
    "platform_user_sole_owned_orgs",
    { p_user_id: parsed.data.userId },
  );
  if (checkErr) return fail("Could not verify org ownership.");
  if (soleOrgs && soleOrgs.length > 0) {
    const names = soleOrgs.map((o) => o.org_name).join(", ");
    return fail(`Reassign ownership first — sole owner of: ${names}.`);
  }

  const svc = createServiceClient();
  // Capture email and audit BEFORE deletion so the record survives the cascade.
  const { data: target } = await svc.auth.admin.getUserById(parsed.data.userId);
  await svc.from("admin_audit_log").insert({
    org_id: null,
    actor_id: actor.id,
    actor_kind: "platform",
    action: "platform.user_deleted",
    target_user_id: parsed.data.userId,
    target_email: target?.user?.email ?? null,
    metadata: {},
  });

  const { error: delErr } = await svc.auth.admin.deleteUser(parsed.data.userId);
  if (delErr) return fail("Could not delete the user.");
  revalidatePath("/admin/users");
  return ok();
}
