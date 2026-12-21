import { Apple, Download, ShieldCheck } from "lucide-react";
import { InstalledVersion } from "./installed-version";
import { Kicker } from "@/components/ui/kicker";
import type { DesktopRelease } from "@/lib/desktop/release-contract";
import { DOWNLOAD_ARCHS } from "@/lib/desktop/release-contract";

export function MacDownloads({ release }: { release: DesktopRelease | null }) {
  if (!release)
    return (
      <p className="text-muted-foreground py-5 text-sm" role="status">
        Mac downloads are temporarily unavailable. You can keep using Monolith
        in your browser.
      </p>
    );
  return (
    <div className="space-y-6 py-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Kicker>Download for macOS</Kicker>
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <ShieldCheck className="size-4" aria-hidden="true" />
            Signed and notarized
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {DOWNLOAD_ARCHS.map((arch) => (
            <a
              key={arch.key}
              href={release.downloads[arch.key]}
              className="bg-surface hover:border-border-hover focus-visible:ring-ring group flex items-center gap-3 rounded-lg border p-4 transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <span className="bg-surface-muted grid size-10 shrink-0 place-items-center rounded-lg">
                <Apple className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-foreground block text-sm font-medium">
                  {arch.label}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {arch.hint}
                </span>
              </span>
              <Download
                className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors"
                aria-hidden="true"
              />
            </a>
          ))}
        </div>

        <p className="text-kicker mt-3 text-xs">
          Latest version {release.latestShell} · Check your chip in the Apple
          menu → About This Mac.
        </p>
        <InstalledVersion latest={release.latestShell} />
      </div>
      <div>
        <Kicker>Installation</Kicker>
        <ol className="text-muted-foreground mt-3 list-decimal space-y-2 pl-5 text-sm">
          <li>Open the .dmg file and drag Monolith into Applications.</li>
          <li>
            Open Monolith from Applications and sign in with your existing
            account.
          </li>
        </ol>
      </div>
      <div className="bg-surface-muted text-muted-foreground space-y-2 rounded-lg border p-4 text-sm">
        <p className="text-foreground font-medium">Updates</p>
        <p>
          Workspace changes arrive when you reopen or refresh Monolith. Mac app
          updates download automatically and install when you quit with ⌘Q.
        </p>
        <p>
          Coming from version 1.0.x? Quit Monolith and replace the old app in
          Applications once to enable automatic updates.
        </p>
      </div>
    </div>
  );
}
