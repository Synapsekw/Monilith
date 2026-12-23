"use client";

import { timeAgo } from "@/lib/boards/automation-runs";
import type { MentionPreview } from "@/lib/collaboration/notification-previews";
import Link from "next/link";
import type { AvailableUpdate } from "@/components/settings/desktop/deployment-notice";
import { EmptyState } from "@/components/ui/empty-state";
import type { AppNotification } from "@/lib/collaboration/notifications-cache";
import { accountDeletedNotificationPayloadSchema } from "@/lib/validations/account";
import { digestNotificationPayloadSchema } from "@/lib/validations/digest";

function label(n: AppNotification): string {
  switch (n.kind) {
    case "mention":
      return "mentioned you in an update";
    case "assigned":
      return "assigned you to an item";
    case "agent_reply":
      // System notification (actor_id null): the comment is authored by the
      // platform bot, not by a member, so there is no actor to join to.
      return "replied to your mention";
    case "automation":
      return "an automation ran on an item";
    case "feedback_response":
      return "updated your feedback request";
    case "account_deleted": {
      // System notification (actor_id null — the actor no longer exists, so there
      // is nobody to join to). Decision D4: the owner who inherited the work is
      // told, rather than having to notice an audit row.
      const parsed = accountDeletedNotificationPayloadSchema.safeParse(
        n.payload,
      );
      if (!parsed.success) return "a teammate deleted their account";
      const who = parsed.data.deletedEmail ?? "A teammate";
      return `${who} deleted their account — you now own their work`;
    }
    case "health_digest": {
      // System notification (actor_id null): the digest numbers ride in
      // payload so no join is needed at render time.
      const parsed = digestNotificationPayloadSchema.safeParse(n.payload);
      if (!parsed.success) return "Weekly plan health digest";
      return parsed.data.narrative
        ? `Weekly digest: ${parsed.data.narrative}`
        : `Weekly digest: ${parsed.data.newCount} new · ${parsed.data.incompleteCount} incomplete · ${parsed.data.overdueCount} overdue`;
    }
    default:
      return "updated an item you follow";
  }
}

function MentionContent({
  notification,
  preview,
}: {
  notification: AppNotification;
  preview?: MentionPreview;
}) {
  const { created_at, board_id, item_id, update_id } = notification;
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
      <span>
        <span className="font-medium">{preview?.author ?? "Someone"}</span>{" "}
        {label(notification)}
      </span>
      {preview && (
        <>
          <span className="text-muted-foreground flex gap-1 text-xs">
            <span className="truncate" title={preview.board}>
              {preview.board}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate" title={preview.item}>
              {preview.item}
            </span>
          </span>
          <span className="line-clamp-2 text-xs">{preview.snippet}</span>
        </>
      )}
      <span className="text-muted-foreground flex items-center justify-between text-xs">
        <time
          dateTime={created_at}
          title={new Date(created_at).toLocaleString()}
        >
          {timeAgo(created_at)}
        </time>
        {board_id && item_id && update_id && (
          <span className="text-primary font-medium">Open update</span>
        )}
      </span>
    </span>
  );
}

const rowClass =
  "hover:bg-state-hover/60 focus-visible:ring-ring flex w-full items-start gap-2 border-b wrap-anywhere pointer-coarse:min-h-11 px-3 py-2 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset";

function NotificationText({
  read,
  text,
}: {
  read: boolean;
  text: React.ReactNode;
}) {
  return (
    <>
      {/* Keep the dot slot when read so all row text aligns. */}
      <span
        className={`mt-1.5 size-2 shrink-0 rounded-full ${read ? "bg-transparent" : "bg-primary"}`}
        aria-label={read ? undefined : "unread"}
        aria-hidden={read || undefined}
      />
      <span
        className={
          read ? "text-muted-foreground min-w-0 flex-1" : "min-w-0 flex-1"
        }
      >
        {text}
      </span>
    </>
  );
}

export function NotificationsList({
  notifications,
  previews,
  onOpen,
  updates = [],
}: {
  notifications: readonly AppNotification[];
  previews?: Record<string, MentionPreview>;
  onOpen: (n: AppNotification) => void;
  updates?: (AvailableUpdate & { read: boolean; onOpen: () => void })[];
}) {
  if (!notifications.length && !updates.length) {
    return (
      <EmptyState
        variant="inline"
        className="px-6"
        title="You're all caught up"
      >
        No notifications. Mentions, assignments and automation results show up
        here.
      </EmptyState>
    );
  }
  return (
    <ul className="max-h-96 overflow-y-auto">
      {updates.map(({ kind, version, read, onOpen }) => (
        <li key={kind}>
          {kind === "workspace" ? (
            <button type="button" onClick={onOpen} className={rowClass}>
              <NotificationText
                read={read}
                text="Refresh your workspace to apply the latest update"
              />
            </button>
          ) : (
            <Link
              href={`/settings/desktop#${kind}-downloads`}
              prefetch={false}
              onClick={onOpen}
              className={rowClass}
            >
              <NotificationText
                read={read}
                text={`Update Monolith for ${kind === "windows" ? "Windows" : "Mac"} to ${version}`}
              />
            </Link>
          )}
        </li>
      ))}
      {notifications.map((n) => (
        <li key={n.id}>
          <button type="button" onClick={() => onOpen(n)} className={rowClass}>
            <NotificationText
              read={!!n.read_at}
              text={
                n.kind === "mention" ? (
                  <MentionContent notification={n} preview={previews?.[n.id]} />
                ) : (
                  label(n)
                )
              }
            />
          </button>
        </li>
      ))}
    </ul>
  );
}
