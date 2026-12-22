import {
  Apple,
  Download,
  Monitor,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Kicker } from "@/components/ui/kicker";
import type { DesktopReleases } from "@/lib/desktop/read-release";
import {
  compareShellVersions,
  DOWNLOAD_ARCHS,
} from "@/lib/desktop/release-contract";
import { InstalledVersion } from "./installed-version";

function InstallerLink({
  href,
  label,
  hint,
  icon: Icon,
  describedBy,
}: {
  href: string;
  label: string;
  hint: string;
  icon: typeof Apple;
  describedBy?: string;
}) {
  return (
    <a
      href={href}
      aria-describedby={describedBy}
      className="bg-surface hover:border-border-hover focus-visible:ring-ring group flex items-center gap-3 rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <span className="bg-surface-muted grid size-10 shrink-0 place-items-center rounded-lg">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-foreground block text-sm font-medium">
          <span className="sr-only">Download </span>
          {label}
        </span>
        <span className="text-muted-foreground block text-xs">{hint}</span>
      </span>
      <Download
        className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors"
        aria-hidden="true"
      />
    </a>
  );
}

const summaryClass =
  "text-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm py-1 text-xs font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none pointer-coarse:py-3.5";

export function DesktopDownloads({ mac, windows }: DesktopReleases) {
  return (
    <div className="text-muted-foreground divide-y text-xs leading-relaxed">
      <section aria-labelledby="mac-downloads" className="space-y-2 py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Kicker id="mac-downloads">Download for macOS</Kicker>
          {mac && (
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Signed and notarized
            </span>
          )}
        </div>
        {mac ? (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {DOWNLOAD_ARCHS.map((arch) => (
                <InstallerLink
                  key={arch.key}
                  href={mac.downloads[arch.key]}
                  label={arch.label}
                  hint={arch.hint}
                  icon={Apple}
                />
              ))}
            </div>
            <p>
              Latest version {mac.latestShell} · Check your chip in the Apple
              menu → About This Mac.
            </p>
            <InstalledVersion latest={mac.latestShell} />
            <p>
              Press <kbd>⌘⇧M</kbd> to show Monolith. Mac app updates download
              automatically and install when you quit with <kbd>⌘Q</kbd>.
            </p>
            <details>
              <summary className={summaryClass}>
                Installing or upgrading on Mac
              </summary>
              <div className="mt-1 space-y-2 text-sm">
                <p>
                  Open the .dmg file and drag Monolith into Applications. Open
                  Monolith from Applications and sign in with your existing
                  account.
                </p>
                <p>
                  Workspace changes arrive when you reopen or refresh Monolith.
                </p>
                <p>
                  Coming from version 1.0.x? Quit Monolith and replace the old
                  app in Applications once to enable automatic updates.
                </p>
              </div>
            </details>
          </>
        ) : (
          <p role="status">
            Mac downloads are temporarily unavailable. Try again later or use
            Monolith in your browser.
          </p>
        )}
      </section>
      <section aria-labelledby="windows-downloads" className="space-y-2 py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Kicker id="windows-downloads">Download for Windows</Kicker>
          {windows && (
            <span
              id="windows-preview"
              className="text-foreground flex items-center gap-1.5 font-medium"
            >
              <ShieldAlert className="size-4" aria-hidden="true" />
              Unsigned preview
            </span>
          )}
        </div>
        {windows ? (
          <>
            <InstallerLink
              href={windows.url}
              label="Windows x64"
              hint={`Version ${windows.version} · .exe`}
              icon={Monitor}
              describedBy="windows-preview windows-warning"
            />
            <p id="windows-warning" className="text-foreground">
              Microsoft Defender SmartScreen may warn you because this installer
              is unsigned.
            </p>
            <InstalledVersion latest={windows.version} platform="win32" />
            <p>
              Run the .exe to install Monolith, then sign in. Press{" "}
              <kbd>Ctrl+Shift+M</kbd> to bring Monolith to the front.
            </p>
            {compareShellVersions(windows.version, "1.2.0") >= 0 ? (
              <>
                <p>
                  Using version 1.1.1? Run this installer once to enable
                  automatic updates.
                </p>
                <p>
                  From version 1.2.0, Monolith checks for updates at launch and
                  every hour. Updates download automatically and install when
                  you quit. To check now, choose Help → Check for Updates…
                </p>
                <p>
                  Monolith signs the update metadata. The installer itself is
                  still unsigned.
                </p>
              </>
            ) : (
              <p>
                For manual updates, choose Help → Download Updates in Monolith
                and run the latest installer.
              </p>
            )}
            <details>
              <summary className={summaryClass}>SHA-256 checksum</summary>
              <code className="bg-surface-muted mt-1 block rounded-sm p-2 break-all select-all">
                {windows.sha256}
              </code>
            </details>
          </>
        ) : (
          <p role="status">
            Windows downloads are temporarily unavailable. Try again later or
            use Monolith in your browser.
          </p>
        )}
      </section>
    </div>
  );
}
