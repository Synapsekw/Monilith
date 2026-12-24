import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/** Accept any pending invitations matching the signed-in user's email.
 * Null means the outcome is unknown. Only a confirmed zero allows setup to
 * consider provisioning the organization named at signup. */
export async function redeemInvitationsForUser(
  supabase: SupabaseClient<Database>,
): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc("redeem_invitations");
    if (error || data === null || !Number.isSafeInteger(data) || data < 0)
      return null;
    return data;
  } catch {
    return null;
  }
}
