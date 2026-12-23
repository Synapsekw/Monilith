import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { authorizeRequestSchema } from "@/lib/validations/mcp-oauth";
import { getOauthClient } from "@/lib/mcp/oauth/client-store";
import { REFRESH_TOKEN_IDLE_DAYS } from "@/lib/mcp/oauth/lifetimes";
import { Button } from "@/components/ui/button";
import { approveConsent, declineConsent } from "./actions";

// Both dynamic reads resolve inside the Suspense boundary (Cache Components) —
// same pattern as src/app/(auth)/change-password/page.tsx.
// Exported for unit tests: the default export wraps this in <Suspense>, which
// the client-side test renderer cannot resolve for an async component.
export async function ConsentGate({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, user] = await Promise.all([searchParams, requireUser()]);
  const parsed = authorizeRequestSchema.safeParse(params);
  if (!parsed.success) {
    return (
      <p>Invalid authorization request: {parsed.error.issues[0]?.message}</p>
    );
  }
  const client = await getOauthClient(parsed.data.client_id);
  if (!client) return <p>Unknown client.</p>;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6 [overflow-wrap:anywhere]">
      <h1 className="text-xl font-semibold">
        {client.client_name} wants to access your Monolith account
      </h1>
      <p className="text-muted-foreground text-sm">
        Signed in as {user.email}. This grants read and write access to your
        boards and items — exactly what you can see and do when logged in.
      </p>
      <p className="text-muted-foreground text-sm">
        It stays connected while you use it. Access ends if it goes unused for{" "}
        {REFRESH_TOKEN_IDLE_DAYS} days, if you change your password or sign out
        everywhere, or when you revoke it in Settings.
      </p>
      {/* An implicit submit must never grant access. */}
      <form action={declineConsent} className="flex flex-wrap gap-3">
        {Object.entries(parsed.data).map(([key, value]) =>
          value === undefined ? null : (
            <input key={key} type="hidden" name={key} value={value} />
          ),
        )}
        <Button type="submit" variant="outline">
          Cancel
        </Button>
        <Button type="submit" formAction={approveConsent}>
          Allow access
        </Button>
      </form>
    </main>
  );
}

export default function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense>
      <ConsentGate searchParams={searchParams} />
    </Suspense>
  );
}
