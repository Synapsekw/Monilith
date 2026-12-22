"use client";

import { useEffect, useState } from "react";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { followDocumentLink } from "@/components/offline/OfflineNavigationGuard";
import { toast } from "sonner";
import { z } from "zod";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  getDesktopBridge,
  getInstalledShellVersion,
} from "@/lib/desktop/bridge";
import { compareShellVersions } from "@/lib/desktop/release-contract";
import { useOnlineStatus } from "@/lib/offline/online-status";

const version = z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/);
const snapshot = z.object({
  build: z.string().min(1).max(128).catch("").optional(),
  mac: version.catch("").optional(),
  windows: version.catch("").optional(),
});

export type AvailableUpdate = {
  kind: "windows" | "mac" | "workspace";
  version: string;
};

// The bell owns this check in the app shell. /ask has its own layout without a
// bell, so the standalone notice below keeps the same workspace toast there.
export function useAvailableUpdates(build?: string) {
  const [updates, setUpdates] = useState<AvailableUpdate[]>([]);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const bridge = getDesktopBridge();
    const platform = bridge?.platform ?? "darwin";
    const installed =
      bridge?.isDesktop && (platform === "darwin" || platform === "win32")
        ? getInstalledShellVersion(platform)
        : null;
    const kind = platform === "win32" ? "windows" : "mac";
    const checkInstaller = version.safeParse(installed).success;
    const url = checkInstaller
      ? "/desktop-build.json"
      : "/desktop-build.json?workspace=1";
    let loaded = build;
    let announced: string | undefined;
    let done = false;
    async function check() {
      if (done || document.hidden || !navigator.onLine) return;
      try {
        const response = await fetch(url, {
          cache: "no-store",
          credentials: "omit",
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return;
        const latest = snapshot.parse(await response.json());
        if (done) return;

        const available: AvailableUpdate[] = [];
        const release = latest[kind];
        if (
          checkInstaller &&
          installed &&
          release &&
          compareShellVersions(installed, release) < 0
        ) {
          available.push({ kind, version: release });
        }
        // Older builds can lack a deployment ID. Seed from the first successful
        // check in that case and keep detecting later deployments and rollbacks.
        if (latest.build) {
          loaded ||= latest.build;
          if (latest.build !== loaded) {
            available.push({ kind: "workspace", version: latest.build });
            if (announced !== latest.build) {
              announced = latest.build;
              toast("A workspace update is ready", {
                id: "desktop-update",
                duration: Infinity,
                description:
                  "Save your work first, or reopen Monolith later to update.",
                action: {
                  label: "Refresh",
                  onClick: () => setConfirming(true),
                },
              });
            }
          } else if (announced) {
            announced = undefined;
            toast.dismiss("desktop-update");
          }
        }
        setUpdates(available);
      } catch {
        // A failed poll leaves the current workspace and previous notices usable.
      }
    }
    void check();
    const timer = window.setInterval(check, 5 * 60 * 1000);
    return () => {
      done = true;
      window.clearInterval(timer);
      if (announced) toast.dismiss("desktop-update");
    };
  }, [build]);

  return {
    updates,
    requestRefresh: () => setConfirming(true),
    dialog: confirming ? (
      <RefreshDialog onClose={() => setConfirming(false)} />
    ) : null,
  };
}

// A pending cloud update can be picked up in the same navigation the user
// already requested. Leave in-page state, editors, uploads and modals alone.
export function WorkspaceUpdateNavigation() {
  const client = useQueryClient();
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (!navigator.onLine || !(event.target instanceof Element)) return;
      const link = event.target.closest("aside[data-collapsed] a[href]");
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.pathname === window.location.pathname
      )
        return;
      if (
        client.isMutating() ||
        document.querySelector(
          // A board's permanent search field and hidden upload controls
          // are present even when there is no editable draft.
          'textarea, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [aria-busy="true"], ' +
            'input:not([hidden], [type="hidden"], [type="search"], [type="file"], [type="checkbox"], [aria-label^="Search" i], [placeholder^="Search" i])',
        )
      )
        return;
      followDocumentLink(event);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [client]);
  return null;
}

function RefreshDialog({ onClose }: { onClose: () => void }) {
  const online = useOnlineStatus();
  const saving = useIsMutating() > 0;
  return (
    <AlertDialog open onOpenChange={onClose}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Refresh your workspace?</AlertDialogTitle>
          <AlertDialogDescription>
            {online
              ? "Save any drafts and wait for uploads to finish before refreshing."
              : "Reconnect to the internet before refreshing."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={!online || saving}
            onClick={() => window.location.reload()}
          >
            Refresh now
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DesktopDeploymentNotice({ build }: { build?: string }) {
  return useAvailableUpdates(build).dialog;
}
