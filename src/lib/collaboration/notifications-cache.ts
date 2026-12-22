import type { Tables } from "@/types/database.types";

export const NOTIFICATIONS_LIMIT = 30;

export type AppNotification = Tables<"notifications">;
export type NotificationsCache = { notifications: AppNotification[] };

const READ_STAMP = "read"; // any non-null marker; server time wins on refetch

export function prependNotification(
  c: NotificationsCache,
  n: AppNotification,
): NotificationsCache {
  if (c.notifications.some((x) => x.id === n.id)) return c;
  return {
    notifications: [n, ...c.notifications].slice(0, NOTIFICATIONS_LIMIT),
  };
}

export function markRead(
  c: NotificationsCache,
  id: string,
): NotificationsCache {
  return markManyRead(c, [id]);
}

export function markManyRead(
  c: NotificationsCache,
  ids: readonly string[],
): NotificationsCache {
  const selected = new Set(ids);
  return {
    notifications: c.notifications.map((x) =>
      selected.has(x.id) && !x.read_at ? { ...x, read_at: READ_STAMP } : x,
    ),
  };
}

/** Undo just our optimistic stamps. Preserve new arrivals and confirmed reads. */
export function undoRead(
  current: NotificationsCache,
  previous: NotificationsCache,
  ids?: readonly string[],
): NotificationsCache {
  const unread = new Set(
    previous.notifications
      .filter((n) => !n.read_at && (!ids || ids.includes(n.id)))
      .map((n) => n.id),
  );
  return {
    notifications: current.notifications.map((n) =>
      unread.has(n.id) && n.read_at === READ_STAMP
        ? { ...n, read_at: null }
        : n,
    ),
  };
}

export function markAllRead(c: NotificationsCache): NotificationsCache {
  return {
    notifications: c.notifications.map((x) =>
      x.read_at ? x : { ...x, read_at: READ_STAMP },
    ),
  };
}

export function unreadCount(c: NotificationsCache): number {
  return c.notifications.reduce((n, x) => (x.read_at ? n : n + 1), 0);
}
