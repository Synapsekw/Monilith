"use client";

import { useEffect, useState, useTransition } from "react";
import { ChevronDown, UsersRound } from "lucide-react";
import {
  loadBoardFolderGrants,
  shareBoard,
  unshareBoard,
} from "@/lib/boards/sharing-actions";
import type { FolderGrant } from "@/lib/boards/folder-levels";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";
import { memberLabel } from "@/lib/ui/member-label";
import { GuestBadge } from "@/components/ui/guest-badge";
import { cn } from "@/lib/utils";

type Member = {
  userId: string;
  fullName: string | null;
  email: string | null;
  /** An org guest: marked with a badge, nothing else changes. */
  isGuest?: boolean;
};
type Grant = { userId: string; access: "viewer" | "editor" };
type Access = "none" | "viewer" | "editor";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

export function ShareBoardDialog({
  boardId,
  members,
  grants,
  open,
  onOpenChange,
}: {
  boardId: string;
  members: Member[];
  grants: Grant[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const initial = new Map<string, Access>(
    grants.map((g) => [g.userId, g.access]),
  );
  const [access, setAccess] = useState<Map<string, Access>>(initial);
  const [error, setError] = useState<string | null>(null);
  // Which member's control the write was for. Two jobs: the error belongs to
  // THAT select (not to all of them), and that select is the one whose focus
  // has to come back after `disabled={pending}` dropped it to <body>.
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const status = useFieldStatus(error);

  // People who reach this board through its folder. Read when the dialog
  // opens (owners only ever open it), never on the board's first paint. A
  // failed read leaves the list empty; the direct grants above still work.
  const [folderGrants, setFolderGrants] = useState<FolderGrant[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void loadBoardFolderGrants({ boardId })
      .then((r) => {
        if (live && r.ok) setFolderGrants(r.data);
      })
      // A rejected call (network, server error) leaves the list empty rather
      // than becoming an unhandled rejection.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open, boardId]);
  const viaFolder = new Map(folderGrants.map((g) => [g.userId, g]));
  const activeSelectRef =
    useRestoreFocusAfterPending<HTMLSelectElement>(pending);

  function change(userId: string, next: Access) {
    // Capture the persisted value so a failed write can be rolled back —
    // otherwise the <select> keeps showing the access level that never saved.
    const previous = access.get(userId) ?? "none";
    setActiveUserId(userId);
    setAccess((prev) => new Map(prev).set(userId, next));
    start(async () => {
      setError(null);
      const r =
        next === "none"
          ? await unshareBoard({ boardId, userId })
          : await shareBoard({ boardId, userId, access: next });
      if (!r.ok) {
        setAccess((prev) => new Map(prev).set(userId, previous));
        setError(r.error);
      }
    });
  }

  // Folder grantees missing from `members` (the roster is capped at 500 and
  // omits Monos, and a grantee can have left the org): still show them, with
  // the identity the grants RPC gives (none) and a fallback label.
  const memberIds = new Set(members.map((m) => m.userId));
  const extraFolderGrants = folderGrants.filter(
    (g) => !memberIds.has(g.userId),
  );
  const sharedCount =
    members.reduce(
      (n, m) =>
        n +
        ((access.get(m.userId) ?? "none") !== "none" || viaFolder.has(m.userId)
          ? 1
          : 0),
      0,
    ) + new Set(extraFolderGrants.map((g) => g.userId)).size;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share board</DialogTitle>
          <DialogDescription>
            People you share with see this board in its folder or under “Shared
            with me” if it’s unfiled. Other boards keep their own sharing
            settings.
          </DialogDescription>
        </DialogHeader>

        {members.length === 0 && extraFolderGrants.length === 0 ? (
          <div className="bg-surface-muted/40 flex flex-col items-center gap-2 rounded-lg border px-6 py-10 text-center">
            <span className="bg-surface text-muted-foreground flex size-10 items-center justify-center rounded-full border">
              <UsersRound className="size-5" />
            </span>
            <p className="text-foreground text-sm font-medium">
              No one else is here yet
            </p>
            <p className="text-muted-foreground max-w-xs text-xs text-pretty">
              Invite people to your organization in Settings, then come back to
              share this board with them.
            </p>
          </div>
        ) : (
          <div className="bg-surface-muted/40 divide-border max-h-[min(60vh,22rem)] divide-y overflow-y-auto rounded-lg border">
            {members.map((m) => {
              const name = memberLabel(m);
              const current = access.get(m.userId) ?? "none";
              const secondary = m.fullName ? m.email : null;
              const folder = viaFolder.get(m.userId);
              return (
                <div
                  key={m.userId}
                  className="flex items-center gap-3 px-3 py-2.5"
                >
                  <span
                    aria-hidden
                    className="bg-surface text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-medium"
                  >
                    {initials(name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="text-foreground block truncate text-sm font-medium">
                        {name}
                      </span>
                      {m.isGuest ? <GuestBadge /> : null}
                    </span>
                    {secondary && (
                      <span className="text-muted-foreground block truncate text-xs">
                        {secondary}
                      </span>
                    )}
                    {folder && (
                      <span className="text-muted-foreground block truncate text-xs">
                        Through folder {folder.folderName} ·{" "}
                        {folder.access === "editor" ? "Editor" : "Viewer"}
                      </span>
                    )}
                  </span>
                  <div className="relative shrink-0">
                    <select
                      ref={
                        m.userId === activeUserId ? activeSelectRef : undefined
                      }
                      aria-label={`Access for ${name}`}
                      {...(m.userId === activeUserId
                        ? status.controlProps
                        : {})}
                      value={current}
                      onChange={(e) =>
                        change(m.userId, e.target.value as Access)
                      }
                      disabled={pending}
                      className={cn(
                        "border-border bg-background text-foreground hover:bg-state-hover focus-visible:ring-ring/50 focus-visible:border-ring h-9 w-32 appearance-none rounded-md border pr-8 pl-3 text-sm capitalize transition-colors",
                        "focus-visible:ring-3 focus-visible:outline-none",
                        "disabled:pointer-events-none disabled:opacity-50",
                        current === "none" && "text-muted-foreground",
                      )}
                    >
                      <option value="none">
                        {folder ? "Via folder" : "No access"}
                      </option>
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                    </select>
                    <ChevronDown
                      aria-hidden
                      className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2"
                    />
                  </div>
                </div>
              );
            })}
            {extraFolderGrants.map((g) => (
              <div
                key={`folder-${g.userId}`}
                className="flex items-center gap-3 px-3 py-2.5"
              >
                <span
                  aria-hidden
                  className="bg-surface text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-medium"
                >
                  ?
                </span>
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate text-sm font-medium">
                    {memberLabel({ fullName: null })}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    Through folder {g.folderName} ·{" "}
                    {g.access === "editor" ? "Editor" : "Viewer"}
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}

        {error ? (
          <FieldStatus field={status} />
        ) : members.length > 0 || extraFolderGrants.length > 0 ? (
          <p className="text-muted-foreground text-xs">
            {sharedCount === 0
              ? "Private — only you can see this board."
              : `Shared with ${sharedCount} ${sharedCount === 1 ? "person" : "people"}.`}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
