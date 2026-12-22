import { getDesktopReleases } from "@/lib/desktop/read-release";
import { Suspense } from "react";
import { PublicHeader } from "@/components/brand/public-header";
import { DesktopDownloads } from "@/components/settings/desktop/desktop-downloads";

export const metadata = { title: "Download Monolith for Mac and Windows" };

export default function DownloadPage() {
  return (
    <div className="prism-entry bg-background text-foreground flex min-h-svh flex-col">
      <PublicHeader current="/download" />
      <main className="flex flex-1 items-center justify-center px-5 py-8">
        <div className="w-full max-w-xl">
          <h1 className="text-3xl font-semibold tracking-tight">
            Monolith for Mac and Windows
          </h1>
          <p className="text-muted-foreground mt-2 mb-3 text-sm">
            Your boards, dashboards and Mono in one window.
          </p>
          <Suspense fallback={<p role="status">Checking for downloads…</p>}>
            <LatestDownloads />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function LatestDownloads() {
  return <DesktopDownloads {...await getDesktopReleases()} />;
}
