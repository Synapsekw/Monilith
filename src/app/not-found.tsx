import { PublicLogo } from "@/components/brand/public-header";
import { NotFoundFallback } from "@/components/shell/not-found-fallback";

/** Branded global 404 — also catches every unmatched URL app-wide. */
export default function RootNotFound() {
  return (
    <main className="prism-entry bg-background text-foreground flex min-h-svh flex-col items-center justify-center">
      <PublicLogo className="[&_svg]:h-7" />
      <NotFoundFallback
        title="Page not found"
        description="The page you're looking for doesn't exist or has moved."
        backHref="/"
        backLabel="Go home"
      />
    </main>
  );
}
