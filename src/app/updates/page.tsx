import type { Metadata } from "next";
import { PublicHeader } from "@/components/brand/public-header";
import { ChangelogTimeline } from "@/components/changelog/changelog-timeline";
import { CHANGELOG } from "@/lib/changelog/entries";

export const metadata: Metadata = {
  title: "Updates · Monolith",
  description:
    "What's new in Monolith — the latest features and fixes. Monolith is in active development.",
};

// Public, unauthenticated, fully static. Wrapped in `dark` so Pulse tokens
// resolve to the always-dark hero aesthetic regardless of the visitor's theme.
export default function UpdatesPage() {
  return (
    <div className="dark prism-entry bg-background text-foreground min-h-dvh">
      <PublicHeader current="/updates" />
      <main className="mx-auto max-w-2xl px-5 py-14 sm:py-20">
        <header className="mb-12">
          {/* Deliberately not <PageHeader>: this is the public marketing
              hero, not app-shell chrome — text-3xl is the intended scale, a
              size step up from PageHeader's text-lg app-page ramp. Type still
              comes from the shared `font-heading` token. */}
          <h1 className="font-heading text-3xl font-bold tracking-tight">
            What&apos;s new
          </h1>
          <p className="text-muted-foreground mt-3 text-sm text-pretty">
            Monolith is in active development. Here&apos;s what we&apos;ve
            shipped, newest first.
          </p>
        </header>

        <ChangelogTimeline entries={CHANGELOG} />
      </main>
    </div>
  );
}
