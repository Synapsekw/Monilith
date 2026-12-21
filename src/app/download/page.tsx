import { getDesktopRelease } from "@/lib/desktop/read-release";
import { Suspense } from "react";
import { Brand } from "@/components/brand/brand";
import { MacDownloads } from "@/components/settings/desktop/mac-downloads";

export const metadata = { title: "Download Monolith for Mac" };

export default function DownloadPage() {
  return (
    <main className="prism-entry bg-background text-foreground flex min-h-svh items-center justify-center px-5 py-12">
      <div className="w-full max-w-xl">
        <Brand />
        <h1 className="mt-10 text-3xl font-semibold tracking-tight">
          Monolith for Mac
        </h1>
        <p className="text-muted-foreground mt-3 mb-5 text-sm">
          Your boards, dashboards and Mono in one window. Press ⌘⇧M to bring it
          forward.
        </p>
        <Suspense fallback={<p role="status">Checking the latest release…</p>}>
          <LatestDownloads />
        </Suspense>
      </div>
    </main>
  );
}

async function LatestDownloads() {
  return <MacDownloads release={await getDesktopRelease()} />;
}
