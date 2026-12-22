"use client";

import { useCallback, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  markNotificationRead,
  markAllNotificationsRead,
} from "@/lib/collaboration/actions";
import {
  markRead,
  markManyRead,
  undoRead,
  markAllRead,
  type NotificationsCache,
} from "@/lib/collaboration/notifications-cache";
import { markItemMentionsRead } from "./notification-actions";
import {
  fetchNotifications,
  notificationsKey,
} from "@/lib/collaboration/use-notifications";
import { assertOnline } from "@/lib/offline/online-status";

type Selection =
  | "all"
  | { notificationId: string }
  | { itemId: string; notificationIds: string[] };
type Ctx = { previous?: NotificationsCache };

export function useNotificationMutations(userId: string) {
  const qc = useQueryClient();
  const key = notificationsKey(userId);

  /**
   * After a successful mark-read there is normally NOTHING to refetch:
   *
   *  - the optimistic patch in `onMutate` already put the cache in its final
   *    state (`read_at` is only ever truthiness-tested, so the placeholder
   *    stamp is as good as the server's timestamp for every reader), and
   *  - the realtime UPDATE handler in `use-notifications.ts` swaps in the real
   *    server row — one event per row, so it covers mark-one and mark-all.
   *
   * Invalidating here re-read the whole 30-row list after every click, and
   * could flicker a just-read row back to unread: a second mark-read queues
   * behind the first (Server Actions dispatch one at a time), so the first
   * one's refetch could land before the second one's write.
   *
   * The one case that still refetches: there was no cached list to patch (the
   * mutation ran before the list loaded, and `cancelQueries` may have dropped
   * that initial load) — then a refetch is the only way the list arrives.
   */
  function settle(c: Ctx | undefined) {
    if (c?.previous) return;
    return qc.invalidateQueries({ queryKey: key });
  }

  const { mutate, mutateAsync } = useMutation<void, Error, Selection, Ctx>({
    // Run the online guard immediately, including when navigation awaits us.
    networkMode: "always",
    mutationFn: async (selection) => {
      assertOnline();
      const res = await (selection === "all"
        ? markAllNotificationsRead()
        : "itemId" in selection
          ? markItemMentionsRead(selection)
          : markNotificationRead(selection));
      if (!res.ok) throw new Error(res.error);
    },
    onMutate: async (selection) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<NotificationsCache>(key);
      if (previous) {
        const next =
          selection === "all"
            ? markAllRead(previous)
            : "itemId" in selection
              ? markManyRead(previous, selection.notificationIds)
              : markRead(previous, selection.notificationId);
        qc.setQueryData(key, next);
      }
      return { previous };
    },
    onError: (_e, selection, c) => {
      const previous = c?.previous;
      if (!previous) return;
      const ids =
        selection === "all"
          ? undefined
          : "itemId" in selection
            ? selection.notificationIds
            : [selection.notificationId];
      qc.setQueryData<NotificationsCache>(key, (current) =>
        current ? undoRead(current, previous, ids) : current,
      );
    },
    onSuccess: (_d, _v, c) => settle(c),
  });

  const markItemRead = useCallback(
    (itemId: string, notificationIds: string[]) =>
      mutate({ itemId, notificationIds }),
    [mutate],
  );

  return {
    markItemRead,
    // Cross-board opens wait for this write. A failed write still rolls
    // back the badge and must not prevent navigation.
    markRead: (id: string) =>
      mutateAsync({ notificationId: id }).catch(() => undefined),
    markAllRead: () => mutate("all"),
  };
}

/** Observe the bell's cache only. Either updates or notifications can arrive first. */
export function useMarkItemMentionsRead(
  userId: string,
  itemId: string | null,
  updates: readonly { id: string }[],
) {
  const { data } = useQuery({
    queryKey: notificationsKey(userId),
    queryFn: () => fetchNotifications(userId),
    enabled: false,
  });
  const { markItemRead } = useNotificationMutations(userId);
  const visit = useRef({ userId, itemId, attempted: new Set<string>() });

  useEffect(() => {
    // One attempt per visit, including across Strict Mode replays and rollbacks.
    if (visit.current.itemId !== itemId || visit.current.userId !== userId)
      visit.current = { userId, itemId, attempted: new Set<string>() };
    const { attempted } = visit.current;
    if (!itemId || !userId || !data || !updates.length) return;
    const visible = new Set(updates.map((u) => u.id));
    const notificationIds = data.notifications
      .filter(
        (n) =>
          n.kind === "mention" &&
          !n.read_at &&
          n.item_id === itemId &&
          n.update_id &&
          visible.has(n.update_id) &&
          !attempted.has(n.id),
      )
      .map((n) => n.id);
    if (!notificationIds.length) return;
    for (const id of notificationIds) attempted.add(id);
    markItemRead(itemId, notificationIds);
  }, [userId, itemId, data, updates, markItemRead]);
}
