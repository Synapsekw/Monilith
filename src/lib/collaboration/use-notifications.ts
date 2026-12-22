"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { fetchMentionPreviews, mentionTargets } from "./notification-previews";
import { createClient } from "@/lib/supabase/client";
import {
  NOTIFICATIONS_LIMIT,
  prependNotification,
  unreadCount,
  type AppNotification,
  type NotificationsCache,
} from "@/lib/collaboration/notifications-cache";

export function notificationsKey(userId: string) {
  return ["notifications", userId] as const;
}

export async function fetchNotifications(
  userId: string,
): Promise<NotificationsCache> {
  const { data, error } = await createClient()
    .from("notifications")
    .select("*")
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .limit(NOTIFICATIONS_LIMIT);
  if (error) throw error;
  return { notifications: data ?? [] };
}

export function useNotifications(userId: string, open = false) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: notificationsKey(userId),
    enabled: !!userId,
    staleTime: Infinity,
    queryFn: () => fetchNotifications(userId),
  });

  // Fetch only while open. Reopening rechecks access and picks up edits.
  // Keep read timestamps out of the key so marking a row costs no read.
  const targets = open ? mentionTargets(query.data?.notifications ?? []) : [];
  const previews = useQuery({
    queryKey: ["mention-previews", userId, targets],
    queryFn: () => fetchMentionPreviews(createClient(), targets),
    enabled: !!userId && targets.length > 0,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const key = notificationsKey(userId);
    const filter = `recipient_id=eq.${userId}`;

    function onInsert(p: RealtimePostgresChangesPayload<AppNotification>) {
      const row = p.new as AppNotification;
      qc.setQueryData<NotificationsCache>(key, (prev) =>
        prev ? prependNotification(prev, row) : prev,
      );
    }
    function onUpdate(p: RealtimePostgresChangesPayload<AppNotification>) {
      const row = p.new as AppNotification;
      qc.setQueryData<NotificationsCache>(key, (prev) =>
        prev
          ? {
              notifications: prev.notifications.map((x) =>
                x.id === row.id ? row : x,
              ),
            }
          : prev,
      );
    }

    let disconnected = false;
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter },
        onInsert,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications", filter },
        onUpdate,
      )
      .subscribe((status) => {
        // Postgres Changes does not replay notifications missed while
        // disconnected. Refresh the bounded list once when the bell rejoins.
        if (status !== "SUBSCRIBED") {
          disconnected = true;
        } else if (disconnected) {
          disconnected = false;
          void qc.invalidateQueries({ queryKey: key });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, qc]);

  const unread = query.data ? unreadCount(query.data) : 0;
  return {
    query,
    unread,
    previews: previews.isFetching ? undefined : previews.data,
  };
}
