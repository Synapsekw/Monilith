"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { getDesktopBridge } from "@/lib/desktop/bridge";

// Only mounted in the workspace. A forced reload could lose a draft or an upload.
export function DesktopDeploymentNotice({ build }: { build?: string }) {
  useEffect(() => {
    if (!build || !getDesktopBridge()?.isDesktop) return;
    let done = false;
    const timer = window.setInterval(
      async () => {
        if (done || document.hidden || !navigator.onLine) return;
        try {
          const response = await fetch("/desktop-build.json", {
            cache: "no-store",
            credentials: "omit",
            signal: AbortSignal.timeout(8000),
          });
          if (!response.ok) return;
          const latest = (await response.json())?.build;
          if (done || typeof latest !== "string" || !latest || latest === build)
            return;
          done = true;
          window.clearInterval(timer);
          toast("A workspace update is ready", {
            id: "desktop-update",
            duration: Infinity,
            description:
              "Save your work first, or reopen Monolith later to update.",
            action: {
              label: "Refresh",
              onClick: () => window.location.reload(),
            },
          });
        } catch {
          // Keep the current workspace usable when the network is unavailable.
        }
      },
      5 * 60 * 1000,
    );
    return () => {
      done = true;
      window.clearInterval(timer);
    };
  }, [build]);
  return null;
}
