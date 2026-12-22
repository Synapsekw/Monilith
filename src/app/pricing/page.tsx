import type { Metadata } from "next";
import { PublicHeader } from "@/components/brand/public-header";
import { ACCESS_NOTE } from "@/lib/billing/access-copy";
import { PricingTable } from "@/components/billing/pricing-table";
import { PricingComparison } from "@/components/billing/pricing-comparison";
import { PricingFaq } from "@/components/billing/pricing-faq";

export const metadata: Metadata = {
  title: "Pricing · Monolith",
  description:
    "Monolith pricing — Core at $10 per user per month for the whole Work OS, Pulse at $24 with AI agents and 500 pooled credits per seat. No seat minimum.",
};

/**
 * Public, unauthenticated, fully static.
 *
 * No `searchParams` is read here on purpose: awaiting searchParams at page
 * level fails `next build` under cacheComponents ("Uncached data outside
 * <Suspense>") while typecheck, lint and unit tests all pass. The cadence is
 * client state, so nothing is needed from the URL.
 *
 * Wrapped in `dark` so Keystone tokens resolve to the always-dark marketing
 * aesthetic regardless of the visitor's theme, matching /updates and /landing.
 */
export default function PricingPage() {
  return (
    <div className="dark prism-entry bg-background text-foreground min-h-dvh">
      <PublicHeader current="/pricing" />
      <main className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <header className="mx-auto mb-12 max-w-[640px] text-center">
          <h1 className="font-heading text-4xl font-bold tracking-[-0.035em] text-balance sm:text-5xl">
            Pay for the seats you use
          </h1>
          <p className="text-muted-foreground mt-4 text-base leading-relaxed sm:text-lg">
            No seat minimum, no bucket jumps. {ACCESS_NOTE}, and you don&apos;t
            need a card to sign up.
          </p>
        </header>

        <PricingTable />
        <PricingComparison />
        <PricingFaq />
      </main>
    </div>
  );
}
