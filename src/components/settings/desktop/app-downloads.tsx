import type { ReactNode } from "react";
import { Share, Tablet } from "lucide-react";
import { Kicker } from "@/components/ui/kicker";

// Keep the guide outside the desktop release boundary. Safari supplies the
// install action, and the site manifest supplies the icon and launch URL.
export function AppDownloads({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col">
      {children}
      <section
        aria-labelledby="ipad-install"
        className="text-muted-foreground space-y-2 border-t py-5 text-xs pointer-coarse:order-first pointer-coarse:border-t-0 pointer-coarse:border-b"
      >
        <div className="flex items-center justify-between gap-2">
          <Kicker id="ipad-install">Monolith for iPad</Kicker>
          <span className="flex items-center gap-1.5">
            <Tablet className="size-4" aria-hidden="true" />
            Web app
          </span>
        </div>
        <ol className="bg-surface marker:text-kicker list-decimal space-y-2 rounded-lg border p-4 pl-9 text-sm leading-relaxed marker:font-mono marker:text-xs">
          <li>
            Open{" "}
            <span className="text-foreground font-medium wrap-anywhere select-all">
              www.monolith.works/download
            </span>{" "}
            in Safari on your iPad.
          </li>
          <li>
            Tap{" "}
            <strong className="text-foreground font-medium whitespace-nowrap">
              <Share
                className="inline size-4 align-text-bottom"
                aria-hidden="true"
              />{" "}
              Share
            </strong>{" "}
            and choose{" "}
            <strong className="text-foreground font-medium">
              Add to Home Screen
            </strong>
            . If you don’t see it, tap More or View More.
          </li>
          <li>
            Turn on{" "}
            <strong className="text-foreground inline-block font-medium">
              Open as Web App
            </strong>{" "}
            if shown, then tap{" "}
            <strong className="text-foreground font-medium">Add</strong>.
          </li>
        </ol>
      </section>
    </div>
  );
}
