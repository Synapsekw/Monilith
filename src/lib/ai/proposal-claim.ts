import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

export const ALREADY_CLAIMED_ERROR =
  "These changes were already handled. Check the board before asking for them again.";
export const CLAIM_FAILED_ERROR =
  "Couldn't start that. Nothing was changed. Please try again.";

const UNIQUE_VIOLATION = "23505";

/**
 * Take a proposal before acting on it, so it is acted on at most once.
 *
 * The primary key of `ai_proposal_claims` decides: of two presses, tabs or
 * retries, one insert lands and the other is refused by the database. Looking
 * for an earlier outcome message cannot do this, because that message is
 * written only after the changes ran.
 *
 * Call it as the LAST step before the first write. A claim is never released,
 * not even when the run fails half way: running a partly applied batch again
 * is the double write this prevents.
 */
export async function claimProposal(
  supabase: SupabaseClient<Database>,
  input: {
    /** The message that carries the proposal, or the id minted with it. */
    proposalId: string;
    orgId: string;
    decision: "applied" | "dismissed";
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { proposalId, orgId, decision } = input;
  // `user_id` defaults to auth.uid() and RLS allows no other value.
  const { error } = await supabase
    .from("ai_proposal_claims")
    .insert({ proposal_id: proposalId, org_id: orgId, decision });
  if (!error) return { ok: true };
  if (error.code !== UNIQUE_VIOLATION) {
    console.error("[assistant] proposal claim failed", error);
    return { ok: false, error: CLAIM_FAILED_ERROR };
  }
  // A dismissal writes nothing but its own record, so repeating one whose
  // record was lost is safe, and is the only way to close that card.
  if (decision === "dismissed") {
    const prior = await supabase
      .from("ai_proposal_claims")
      .select("decision")
      .eq("proposal_id", proposalId)
      .maybeSingle();
    if (prior.data?.decision === "dismissed") return { ok: true };
  }
  return { ok: false, error: ALREADY_CLAIMED_ERROR };
}
