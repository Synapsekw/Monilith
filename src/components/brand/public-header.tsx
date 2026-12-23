import Link from "next/link";
import { AssemblyBrand } from "@/components/landing/assembly-brand";
import { Button } from "@/components/ui/button";
import { ACCESS_CTA } from "@/lib/billing/access-copy";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/landing", label: "Home" },
  { href: "/pricing", label: "Pricing" },
  { href: "/updates", label: "Updates" },
  { href: "/download", label: "Download" },
];

/** The horizontal logo, in the current text colour. */
export function PublicLogo({ className }: { className?: string }) {
  return (
    <Link
      href="/landing"
      aria-label="Monolith home"
      className={cn(
        "text-foreground focus-visible:ring-ring block shrink-0 rounded-md [--assembly-brand-color:currentColor] focus-visible:ring-2 focus-visible:outline-none pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center [&_svg]:h-5 [&_svg]:w-auto",
        className,
      )}
    >
      <AssemblyBrand />
    </Link>
  );
}

/**
 * Navigation for the public pages around the landing page. A Server Component
 * with no session read, so those pages stay static.
 */
export function PublicHeader({ current }: { current?: string }) {
  return (
    <header className="border-border bg-background/80 sticky top-0 z-10 border-b backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3 sm:px-8">
        <PublicLogo />
        <nav
          aria-label="Main navigation"
          className="-mx-2 flex items-center max-sm:order-last max-sm:w-full"
        >
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={l.href === current ? "page" : undefined}
              className={cn(
                "text-muted-foreground hover:text-foreground focus-visible:ring-ring flex h-9 items-center rounded-md px-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none sm:px-3 pointer-coarse:h-11",
                l.href === current && "text-foreground font-medium",
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="ghost">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link href="/signup">{ACCESS_CTA}</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
