import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  INVITE_SET_PASSWORD_PATH,
  RECOVERY_PASSWORD_PATH,
} from "@/lib/auth/invite-paths";

/**
 * The invitation or reset can be sent by an admin in a different browser.
 * Verify its one-time hash with the recipient's cookie-writing client. Neither
 * flow should redeem invitations or provision an organization here.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  function redirectTo(path: string) {
    const response = NextResponse.redirect(new URL(path, origin));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  const invalid =
    type === "recovery"
      ? "/login?error=recovery_link"
      : "/login?error=invite_link";
  if (!tokenHash || (type !== "invite" && type !== "recovery"))
    return redirectTo(invalid);

  const supabase = await createClient();
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error || !data.user || !data.session) return redirectTo(invalid);
  } catch {
    return redirectTo(invalid);
  }

  return redirectTo(
    type === "invite" ? INVITE_SET_PASSWORD_PATH : RECOVERY_PASSWORD_PATH,
  );
}
