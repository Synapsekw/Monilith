"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import {
  prependActivity,
  prependUpdate,
  removeUpdate,
  replaceUpdate,
  type ActivityCache,
  type ItemActivity,
  type ItemUpdate,
  type UpdatesCache,
} from "@/lib/collaboration/cache";
import {
  prependAttachment,
  removeAttachment,
  type Attachment,
  type AttachmentsCache,
} from "@/lib/collaboration/attachments-cache";
import { itemAttachmentsKey } from "@/lib/collaboration/use-item-attachments";

const UPDATES_LIMIT = 30;
const ACTIVITY_LIMIT = 50;

export function itemUpdatesKey(itemId: string) {
  return ["item-updates", itemId] as const;
}
export function linkedUpdateKey(
  itemId: string | null,
  updateId: string | null | undefined,
) {
  return ["linked-item-update", itemId, updateId] as const;
}
export function itemActivityKey(itemId: string) {
  return ["item-activity", itemId] as const;
}

export function useItemCollab(
  itemId: string | null,
  targetUpdateId?: string | null,
) {
  const qc = useQueryClient();

  const updates = useQuery({
    queryKey: itemUpdatesKey(itemId ?? "none"),
    enabled: !!itemId,
    // We only subscribe while the sheet is open. A closed thread may have
    // acquired a new mention since the last time it was viewed.
    refetchOnMount: "always",
    refetchOnReconnect: "always",
    refetchOnWindowFocus: "always",
    staleTime: Infinity,
    queryFn: async (): Promise<UpdatesCache> => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("item_updates")
        .select("*")
        .eq("item_id", itemId!)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(UPDATES_LIMIT);
      // Throw, don't swallow: a discarded error was cached as a SUCCESSFUL
      // empty list, so the panel rendered blank and react-query never retried.
      if (error) throw error;
      return { updates: (data ?? []) as ItemUpdate[] };
    },
  });

  // Keep the deep link separate from the shared latest-page cache so an
  // older post never displaces a recent one, or appears on later opens.
  const needsTarget =
    !!itemId &&
    !!targetUpdateId &&
    updates.isSuccess &&
    !updates.isFetching &&
    !updates.data.updates.some((u) => u.id === targetUpdateId);
  const target = useQuery({
    queryKey: linkedUpdateKey(itemId, targetUpdateId),
    enabled: needsTarget,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("item_updates")
        .select("*")
        .eq("item_id", itemId!)
        .eq("id", targetUpdateId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const activity = useQuery({
    queryKey: itemActivityKey(itemId ?? "none"),
    enabled: !!itemId,
    staleTime: Infinity,
    queryFn: async (): Promise<ActivityCache> => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("item_activities")
        .select("*")
        .eq("item_id", itemId!)
        .order("created_at", { ascending: false })
        .limit(ACTIVITY_LIMIT);
      // Throw, don't swallow (see item_updates read above): surface isError
      // so the Activity tab shows a retryable error instead of a blank list.
      if (error) throw error;
      return { activities: (data ?? []) as ItemActivity[] };
    },
  });

  useEffect(() => {
    if (!itemId) return;
    const supabase = createClient();
    const filter = `item_id=eq.${itemId}`;
    const uKey = itemUpdatesKey(itemId);
    const aKey = itemActivityKey(itemId);
    const atKey = itemAttachmentsKey(itemId);

    function onUpdate(p: RealtimePostgresChangesPayload<ItemUpdate>) {
      if (p.eventType === "DELETE") {
        const id = (p.old as Partial<ItemUpdate>).id;
        if (id) {
          qc.setQueriesData({ queryKey: linkedUpdateKey(itemId, id) }, null);
          qc.setQueryData<UpdatesCache>(uKey, (prev) =>
            prev ? removeUpdate(prev, id) : prev,
          );
        }
        return;
      }
      const row = p.new as ItemUpdate;
      if (p.eventType === "UPDATE") {
        qc.setQueriesData({ queryKey: linkedUpdateKey(itemId, row.id) }, row);
      }
      qc.setQueryData<UpdatesCache>(uKey, (prev) =>
        prev
          ? prev.updates.some((u) => u.id === row.id)
            ? replaceUpdate(prev, row)
            : p.eventType === "INSERT"
              ? prependUpdate(prev, row)
              : prev
          : prev,
      );
    }

    function onActivity(p: RealtimePostgresChangesPayload<ItemActivity>) {
      if (p.eventType !== "INSERT") return; // append-only
      const row = p.new as ItemActivity;
      qc.setQueryData<ActivityCache>(aKey, (prev) =>
        prev ? prependActivity(prev, row) : prev,
      );
    }

    function onAttachment(p: RealtimePostgresChangesPayload<Attachment>) {
      if (p.eventType === "DELETE") {
        const id = (p.old as Partial<Attachment>).id;
        if (id)
          qc.setQueryData<AttachmentsCache>(atKey, (prev) =>
            prev ? removeAttachment(prev, id) : prev,
          );
        return;
      }
      if (p.eventType !== "INSERT") return;
      const row = p.new as Attachment;
      qc.setQueryData<AttachmentsCache>(atKey, (prev) =>
        prev ? prependAttachment(prev, row) : prev,
      );
    }

    const channel = supabase
      .channel(`item:${itemId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "item_updates", filter },
        onUpdate,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "item_activities", filter },
        onActivity,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attachments", filter },
        onAttachment,
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [itemId, qc]);

  return {
    updates:
      needsTarget && target.data
        ? {
            ...updates,
            data: { updates: [...updates.data.updates, target.data] },
          }
        : updates,
    targetUnavailable:
      needsTarget && (target.isError || (target.isSuccess && !target.data)),
    activity,
  };
}
