import { getDesktopReleases } from "@/lib/desktop/read-release";
import { Suspense } from "react";
import { PublicHeader } from "@/components/brand/public-header";
import { AppDownloads } from "@/components/settings/desktop/app-downloads";
import { DesktopDownloads } from "@/components/settings/desktop/desktop-downloads";

const title = "Monolith for Mac, Windows and iPad";
export const metadata = { title: `Get ${title}` };

export default function DownloadPage() {
  return (
    <div className="prism-entry bg-background text-foreground flex min-h-svh flex-col">
      <PublicHeader current="/download" />
      <main className="flex flex-1 items-center justify-center px-5 py-8">
        <div className="w-full max-w-xl">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {title}
          </h1>
          <p className="text-muted-foreground mt-2 mb-3 text-sm">
            Download the desktop app or add Monolith to your iPad Home Screen.
          </p>
          <AppDownloads>
            <Suspense fallback={<p role="status">Checking for downloads…</p>}>
              <LatestDownloads />
            </Suspense>
          </AppDownloads>
        </div>
      </main>
    </div>
  );
}

async function LatestDownloads() {
  return <DesktopDownloads {...await getDesktopReleases()} />;
}
