import * as z from "zod";

export const orgRoleSchema = z.enum(["owner", "admin", "member", "guest"]);

export const setMemberRoleSchema = z.object({
  orgId: z.string().uuid(),
  userId: z.string().uuid(),
  role: orgRoleSchema,
});
export type SetMemberRoleInput = z.infer<typeof setMemberRoleSchema>;

export const memberTargetSchema = z.object({
  orgId: z.string().uuid(),
  userId: z.string().uuid(),
});
export type MemberTargetInput = z.infer<typeof memberTargetSchema>;

// Invites never grant owner; owner is granted only by promotion of an existing member.
export const inviteMemberSchema = z.object({
  orgId: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(["admin", "member", "guest"]).default("member"),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const revokeInviteSchema = z.object({ inviteId: z.string().uuid() });
export type RevokeInviteInput = z.infer<typeof revokeInviteSchema>;

// Platform: assign/revoke any role anywhere — same shape as org role change.
export const platformSetOrgRoleSchema = setMemberRoleSchema;
export type PlatformSetOrgRoleInput = SetMemberRoleInput;

export const platformUserTargetSchema = z.object({ userId: z.string().uuid() });
export type PlatformUserTargetInput = z.infer<typeof platformUserTargetSchema>;

// Platform: grant an org's AI allowance (tier + monthly credit ceiling). This is
// the operator-controlled entitlement only — `ai_mode` stays with the org admin.
//
// The vocabulary is the billing design's, not a free label: `core` = no AI,
// `pulse` = the metered AI tier, `trial` = the 14-day grant, `enterprise` =
// admin-set ceiling. `none` remains for an org with no plan at all. It must stay
// in lockstep with `org_billing.tier`'s check constraint and with the TIERS
// array in OrgAiPlanForm. Replaced `starter`/`pro`, which no org ever held.
export const setOrgAiPlanSchema = z.object({
  orgId: z.string().uuid(),
  tier: z.enum(["none", "core", "pulse", "trial", "enterprise"]),
  monthlyCreditLimit: z.number().int().min(0).max(1_000_000),
});
export type SetOrgAiPlanInput = z.infer<typeof setOrgAiPlanSchema>;

const adminEmail = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));
// Never trim a password. Preserve exactly what the admin will hand over.
const temporaryPassword = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .refine(
    (value) => value.trim().length > 0,
    "Enter a password that isn't just spaces.",
  );

export const platformCreateUserSchema = z.object({
  email: adminEmail,
  password: temporaryPassword,
});

export const platformSetPasswordSchema = z.object({
  userId: z.string().uuid(),
  password: temporaryPassword,
  verifiedEmail: adminEmail.optional(),
});
export type PlatformSetPasswordInput = z.infer<
  typeof platformSetPasswordSchema
>;
