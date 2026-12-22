import { getDesktopReleases } from "@/lib/desktop/read-release";
import { Suspense } from "react";
import { Brand } from "@/components/brand/brand";
import { DesktopDownloads } from "@/components/settings/desktop/desktop-downloads";

export const metadata = { title: "Download Monolith for Mac and Windows" };

export default function DownloadPage() {
  return (
    <main className="prism-entry bg-background text-foreground flex min-h-svh items-center justify-center px-5 py-8">
      <div className="w-full max-w-xl">
        <Brand />
        <h1 className="mt-7 text-3xl font-semibold tracking-tight">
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
  );
}

async function LatestDownloads() {
  return <DesktopDownloads {...await getDesktopReleases()} />;
}
