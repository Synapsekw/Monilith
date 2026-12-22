"use server";
import {
  platformDeactivateUser,
  platformReactivateUser,
  platformResetUserPassword,
  platformCreateUser,
  platformSetUserPassword,
  platformDeleteUser,
  platformApproveUser,
  platformRejectUser,
} from "./actions";

import { fail, type ActionResult } from "@/lib/actions/result";

/**
 * Async server-action wrappers for ban/unban, callable from the client
 * `UserRowActions` component. Re-exported as async function declarations so the
 * Turbopack "use server" export check accepts them across the client boundary.
 * Both already fail closed via isPlatformAdmin().
 */
export async function deactivateUserAction(
  userId: string,
): Promise<ActionResult> {
  return platformDeactivateUser({ userId });
}

export async function reactivateUserAction(
  userId: string,
): Promise<ActionResult> {
  return platformReactivateUser({ userId });
}

export async function resetUserPasswordAction(
  userId: string,
): Promise<ActionResult> {
  return platformResetUserPassword({ userId });
}

export async function createUserAction(data: FormData): Promise<ActionResult> {
  if (!(data instanceof FormData)) return fail("Invalid input.");
  return platformCreateUser({
    email: data.get("email"),
    password: data.get("password"),
  });
}

export async function setUserPasswordAction(
  userId: string,
  data: FormData,
): Promise<ActionResult> {
  if (!(data instanceof FormData)) return fail("Invalid input.");
  return platformSetUserPassword({
    userId,
    password: data.get("password"),
    verifiedEmail: data.get("verifiedEmail") ?? undefined,
  });
}

export async function deleteUserAction(userId: string): Promise<ActionResult> {
  return platformDeleteUser({ userId });
}

export async function approveUserAction(userId: string): Promise<ActionResult> {
  return platformApproveUser({ userId });
}

export async function rejectUserAction(userId: string): Promise<ActionResult> {
  return platformRejectUser({ userId });
}
