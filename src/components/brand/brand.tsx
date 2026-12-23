import Link from "next/link";
import { nunito } from "@/lib/fonts";
import { MonolithMark } from "@/components/brand/monolith-mark";
import { cn } from "@/lib/utils";

/**
 * Nav brand, linking to /landing. Expanded, it renders the MONOLITH wordmark
 * with the letter I recut as the monolith slab (the same Nunito ExtraBold face
 * as everywhere else). Collapsed, it shows the Assembly mark alone.
 * A visually-hidden "MONOLITH" keeps the wordmark's accessible name intact for
 * screen readers, since the visible letters are split around the slab glyph.
 *
 * Nunito 800 here is the WORDMARK face, not the UI font: the product type is
 * Inter (see src/app/layout.tsx). This divergence is deliberate — the logotype
 * keeps its rounded ExtraBold identity. Do not "unify" it.
 */
export function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link
      href="/landing"
      aria-label="MONOLITH — landing"
      className={cn(
        "focus-visible:ring-ring flex w-fit items-center gap-2 rounded-md px-1 py-0.5 focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
        !collapsed && "-ml-1",
      )}
    >
      {collapsed ? (
        <MonolithMark className="text-foreground size-6" />
      ) : (
        <>
          <span
            aria-hidden="true"
            className={cn(
              nunito.className,
              "inline-flex items-baseline text-sm font-extrabold tracking-wide",
            )}
          >
            MONOL
            <svg
              viewBox="8.6 3.2 6.8 17.6"
              aria-hidden="true"
              className="w-auto"
              style={{
                height: "0.72em",
                margin: "0 0.05em",
                transform: "translateY(0.008em)",
              }}
            >
              <path d="M8.6 5 15.4 3.2V20.8H8.6Z" fill="currentColor" />
            </svg>
            TH
          </span>
          <span className="sr-only">MONOLITH</span>
        </>
      )}
    </Link>
  );
}
