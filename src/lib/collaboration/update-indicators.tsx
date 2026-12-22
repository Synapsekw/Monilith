"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { typedRpc } from "@/lib/supabase/typed-rpc";
import { markItemUpdatesRead } from "./update-read-actions";
import { useMarkItemMentionsRead } from "./use-notification-mutations";

const summarySchema = z.record(
  z.string().uuid(),
  z.object({
    latestId: z.string().uuid(),
    unread: z.number().int().nonnegative(),
    mentioned: z.boolean(),
  }),
);
type Indicators = z.infer<typeof summarySchema>;
const Context = createContext<{
  boardId: string;
  userId: string;
  indicators: Indicators | undefined;
} | null>(null);

export function indicatorsKey(boardId: string, userId?: string) {
  return userId
    ? (["update-indicators", boardId, userId] as const)
    : (["update-indicators", boardId] as const);
}

/** One bounded query shared by every virtualized row, across view switches. */
export function UpdateIndicatorsProvider({
  boardId,
  userId,
  enabled,
  children,
}: {
  boardId: string;
  userId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const { data } = useQuery({
    queryKey: indicatorsKey(boardId, userId),
    refetchOnWindowFocus: true,
    staleTime: 0,
    enabled:
      enabled && !!userId && z.string().uuid().safeParse(boardId).success,
    queryFn: async () => {
      const { data, error } = await typedRpc(
        createClient(),
        "board_update_indicators",
        { p_board_id: boardId },
      );
      if (error) throw error;
      return summarySchema.parse(data);
    },
  });
  const value = useMemo(
    () => (enabled ? { boardId, userId, indicators: data } : null),
    [enabled, boardId, userId, data],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useUpdateIndicator(itemId: string) {
  return useContext(Context)?.indicators?.[itemId];
}

function subscribeVisibility(listener: () => void) {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}
function isVisible() {
  return document.visibilityState === "visible";
}

/** Only mounted when the Updates tab has loaded successfully. A hidden
 * window, a different tab and failed loads must all leave badges alone. */
export function ViewedUpdates(props: {
  itemId: string;
  updates: readonly { id: string }[];
}) {
  const context = useContext(Context);
  const visible = useSyncExternalStore(
    subscribeVisibility,
    isVisible,
    () => false,
  );
  if (!visible || !context || !props.updates.length) return null;
  return <ReadThread {...props} {...context} />;
}

function ReadThread({
  boardId,
  userId,
  indicators,
  itemId,
  updates,
}: {
  boardId: string;
  userId: string;
  indicators: Indicators | undefined;
  itemId: string;
  updates: readonly { id: string }[];
}) {
  const qc = useQueryClient();
  useMarkItemMentionsRead(userId, itemId, updates);
  const indicator = indicators?.[itemId];
  const latestId =
    indicator?.unread && updates.some((u) => u.id === indicator.latestId)
      ? indicator.latestId
      : null;
  const attempted = useRef<string | null>(null);
  useEffect(() => {
    if (!latestId || attempted.current === latestId) return;
    attempted.current = latestId;
    // Resolve against the latest cache, not the snapshot from the render.
    // A newer realtime post must survive this action's late response.
    void markItemUpdatesRead({ itemId, updateId: latestId })
      .then((result) => {
        if (!result.ok) return;
        qc.setQueryData<Indicators>(
          indicatorsKey(boardId, userId),
          (current) => {
            if (current?.[itemId]?.latestId !== latestId) return current;
            return {
              ...current,
              [itemId]: { latestId, unread: 0, mentioned: false },
            };
          },
        );
      })
      .catch(() => {
        /* Keep unread on transport failure. Retry on next open. */
      });
  }, [boardId, userId, itemId, latestId, qc]);
  return null;
}
