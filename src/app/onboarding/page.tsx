import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Brand } from "@/components/brand/brand";
import { Button } from "@/components/ui/button";
import { OnboardingForm } from "@/components/onboarding/onboarding-form";
import { getUserOrgs, requireUser } from "@/lib/auth/session";
import { finishAccountSetup } from "@/lib/auth/finish-setup";
import { createClient } from "@/lib/supabase/server";

function SetupRetry() {
  return (
    <form
      action="/onboarding"
      method="get"
      className="w-full max-w-sm space-y-4 text-center"
    >
      <p role="alert">
        We couldn&apos;t finish setting up your account. Please try again.
      </p>
      <Button type="submit">Try again</Button>
    </form>
  );
}

/** Exported for the page test (the default export is a sync Suspense wrapper). */
export async function OnboardingGate() {
  const user = await requireUser();

  const orgs = await getUserOrgs().catch(() => null);
  if (!orgs) return <SetupRetry />;
  if (orgs.length > 0) redirect("/");

  // An account approved after signing up never ran the callback's setup, so a
  // pending invitation may be waiting, or the org named at signup may not exist
  // yet: run the shared setup (redeem, otherwise provision) rather than asking
  // the user to create an org. With no `org_name` in the metadata nothing is
  // created. Only show the form after a successful, empty membership read.
  let created: boolean | null = null;
  try {
    const client = await createClient();
    const setup = await finishAccountSetup(user, client);
    if (setup.ok) {
      // getUserOrgs() is request-cached and still holds the empty list.
      const { data, error } = await client
        .from("organizations")
        .select("id")
        .limit(1);
      if (!error && data) created = data.length > 0;
    }
  } catch {
    created = null;
  }
  if (created === null) return <SetupRetry />;
  // redirect() throws — keep it outside the try/catch.
  if (created) redirect("/");

  return (
    <div className="w-full max-w-sm">
      <OnboardingForm />
    </div>
  );
}

export default function OnboardingPage() {
  // The cookie-bound auth check + org lookup stream behind a Suspense boundary so
  // the route satisfies Cache Components; the brand chrome is the static shell.
  return (
    <main className="prism-entry bg-background flex min-h-svh flex-col items-center justify-center gap-6 px-4 py-10">
      <Brand />
      <Suspense>
        <OnboardingGate />
      </Suspense>
    </main>
  );
}
