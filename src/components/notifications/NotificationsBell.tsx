"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useNotifications } from "@/lib/collaboration/use-notifications";
import { useNotificationMutations } from "@/lib/collaboration/use-notification-mutations";
import { useInvitations } from "@/lib/collaboration/use-invitations";
import {
  takeInviteFlash,
  useInvitationResponses,
} from "@/lib/collaboration/use-invitation-responses";
import {
  invitationSummary,
  type PendingInvitation,
} from "@/lib/collaboration/invitations";
import type { AppNotification } from "@/lib/collaboration/notifications-cache";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import {
  useAvailableUpdates,
  WorkspaceUpdateNavigation,
  type AvailableUpdate,
} from "@/components/settings/desktop/deployment-notice";
import { NotificationsList } from "./NotificationsList";
import { InvitationsSection } from "./InvitationsSection";

/** Per-user list of invitation ids this browser has already announced. */
const announcedKey = (userId: string) => `monolith:invites-announced:${userId}`;
const ANNOUNCED_CAP = 100;

function readAnnounced(userId: string): string[] {
  try {
    const raw = window.localStorage.getItem(announcedKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function unannouncedInvitations(
  userId: string,
  invites: readonly PendingInvitation[],
): PendingInvitation[] {
  if (!userId || invites.length === 0) return [];
  const seen = new Set(readAnnounced(userId));
  return invites.filter((i) => !seen.has(i.id));
}

function markAnnounced(
  userId: string,
  invites: readonly PendingInvitation[],
): void {
  try {
    const ids = [
      ...new Set([...invites.map((i) => i.id), ...readAnnounced(userId)]),
    ].slice(0, ANNOUNCED_CAP);
    window.localStorage.setItem(announcedKey(userId), JSON.stringify(ids));
  } catch {
    // Storage unavailable: the badge is still the cue.
  }
}

// One local marker per account and channel. No synthetic collaboration rows or
// server writes, and a newer version automatically becomes unread.
function readVersion(userId: string, kind: AvailableUpdate["kind"]) {
  try {
    return window.localStorage.getItem(`monolith:update:${userId}:${kind}`);
  } catch {
    return null;
  }
}

export function NotificationsBell({
  userId,
  build,
}: {
  userId: string;
  build?: string;
}) {
  const router = useRouter();
  const [bellOpen, setBellOpen] = useState(false);
  const { query, unread, previews } = useNotifications(userId, bellOpen);
  const { markRead, markAllRead } = useNotificationMutations(userId);
  const { invites, count: inviteCount } = useInvitations(userId);
  const {
    onAccept,
    onDecline,
    pendingId,
    error: inviteError,
  } = useInvitationResponses(userId, invites);

  const { updates, requestRefresh, dialog } = useAvailableUpdates(build);
  const [read, setRead] = useState(() => ({
    workspace: readVersion(userId, "workspace"),
    mac: readVersion(userId, "mac"),
    windows: readVersion(userId, "windows"),
  }));

  function markUpdateRead({ kind, version }: AvailableUpdate) {
    setRead((previous) => ({ ...previous, [kind]: version }));
    try {
      window.localStorage.setItem(`monolith:update:${userId}:${kind}`, version);
    } catch {
      // Still read for this session when persistent storage is unavailable.
    }
  }

  const notices = updates.map((update) => ({
    ...update,
    read: read[update.kind] === update.version,
    onOpen: () => {
      markUpdateRead(update);
      setBellOpen(false);
      if (update.kind === "workspace") requestRefresh();
    },
  }));
  const unreadUpdates = notices.filter((update) => !update.read);
  const badge = unread + inviteCount + unreadUpdates.length;

  // After an accept the page was reloaded onto the folder; say what happened.
  useEffect(() => {
    const message = takeInviteFlash();
    if (message) toast.success(message);
  }, []);

  // A pending invitation must not depend on someone noticing a badge: the
  // first time this browser sees one (an invite that arrived while they were
  // away, found on their next sign-in, or pushed live), say so once and offer
  // to open it. Uses the invitations the bell already loaded: no extra read.
  useEffect(() => {
    const fresh = unannouncedInvitations(userId, invites);
    if (fresh.length === 0) return;
    markAnnounced(userId, invites);
    toast(
      fresh.length === 1
        ? invitationSummary(fresh[0])
        : `You have ${fresh.length} pending invitations`,
      {
        description: "Open your notifications to accept or decline.",
        action: { label: "View", onClick: () => setBellOpen(true) },
        duration: 12000,
      },
    );
  }, [userId, invites]);

  useEffect(() => {
    // The desktop shell exposes `window.monolith` via its preload bridge; in a
    // plain browser this is undefined and the effect is a no-op. Guarding on the
    // object rather than a user-agent sniff keeps the web build unaware of the
    // desktop app.
    //
    // Publishes `badge`, not `unread`: that is the number rendered in the bell
    // above, and a dock showing 2 while the bell shows 3 reads as a bug.
    getDesktopBridge()?.setBadge?.(badge);
  }, [badge]);

  async function open(n: AppNotification) {
    setBellOpen(false);
    const read = n.read_at ? undefined : markRead(n.id);
    if (n.kind === "health_digest" || n.kind === "account_deleted") {
      // These org-wide notifications have no board or item.
      await read;
      window.location.assign(
        n.kind === "health_digest" ? "/dashboards" : "/settings/members",
      );
      return;
    }
    if (!n.board_id) return;

    const path = `/boards/${n.board_id}`;
    const sameBoard = window.location.pathname === path;
    const url = sameBoard
      ? new URL(window.location.href)
      : new URL(path, window.location.origin);
    if (n.item_id) url.searchParams.set("item", n.item_id);
    else url.searchParams.delete("item");
    if (n.kind === "mention" && n.item_id && n.update_id)
      url.searchParams.set("update", n.update_id);
    else url.searchParams.delete("update");

    if (sameBoard) {
      window.history.pushState(null, "", url);
    } else {
      // A route change can interrupt a queued Server Action.
      await read;
      router.push(url.pathname + url.search);
    }
  }

  return (
    <Popover open={bellOpen} onOpenChange={setBellOpen}>
      {updates.some((update) => update.kind === "workspace") && (
        <WorkspaceUpdateNavigation />
      )}
      {dialog}
      <PopoverTrigger
        aria-label="Notifications"
        className="hover:bg-state-hover focus-visible:ring-ring relative grid size-9 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none pointer-coarse:size-11"
      >
        <Bell className="size-4" />
        {badge > 0 && (
          <span className="bg-primary text-primary-foreground text-3xs absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full px-1 leading-4">
            {badge > 9 ? "9+" : badge}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-(--radix-popover-content-available-height) w-80 overflow-y-auto p-0"
      >
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          {(unread > 0 || unreadUpdates.length > 0) && (
            <button
              onClick={() => {
                if (unread > 0) markAllRead();
                unreadUpdates.forEach(markUpdateRead);
              }}
              className="text-muted-foreground hover:text-foreground text-xs pointer-coarse:min-h-11"
            >
              Mark all read
            </button>
          )}
        </div>
        <InvitationsSection
          invites={invites}
          onAccept={onAccept}
          onDecline={onDecline}
          pendingId={pendingId}
          error={inviteError}
        />
        <NotificationsList
          updates={notices}
          notifications={query.data?.notifications ?? []}
          previews={previews}
          onOpen={open}
        />
      </PopoverContent>
    </Popover>
  );
}
