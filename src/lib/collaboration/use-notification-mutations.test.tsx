import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const markItemMentionsRead = vi.fn();
const fetchNotifications = vi.fn();
vi.mock("@/lib/collaboration/notification-actions", () => ({
  markItemMentionsRead: (...a: unknown[]) => markItemMentionsRead(...a),
}));

const markNotificationRead = vi.fn();
const markAllNotificationsRead = vi.fn();
vi.mock("@/lib/collaboration/actions", () => ({
  markNotificationRead: (...a: unknown[]) => markNotificationRead(...a),
  markAllNotificationsRead: (...a: unknown[]) => markAllNotificationsRead(...a),
}));
// `notificationsKey` lives next to the realtime hook; importing the real module
// would drag the browser Supabase client into jsdom for a one-line key helper.
vi.mock("@/lib/collaboration/use-notifications", () => ({
  fetchNotifications: () => fetchNotifications(),
  notificationsKey: (userId: string) => ["notifications", userId] as const,
}));

import {
  useNotificationMutations,
  useMarkItemMentionsRead,
} from "./use-notification-mutations";
import type {
  AppNotification,
  NotificationsCache,
} from "./notifications-cache";

const USER = "u1";
const KEY = ["notifications", USER] as const;

const row = (id: string, read_at: string | null = null) =>
  ({ id, read_at }) as unknown as AppNotification;

function setup(seed?: NotificationsCache) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  if (seed) qc.setQueryData<NotificationsCache>(KEY, seed);
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useNotificationMutations(USER), {
    wrapper,
  });
  const cached = () => qc.getQueryData<NotificationsCache>(KEY);
  return { result, invalidate, cached, qc, wrapper };
}

beforeEach(() => {
  markItemMentionsRead.mockReset().mockResolvedValue({ ok: true });
  fetchNotifications.mockReset();
  markNotificationRead.mockReset().mockResolvedValue({ ok: true });
  markAllNotificationsRead.mockReset().mockResolvedValue({ ok: true });
});

describe("useNotificationMutations", () => {
  it("marks one read optimistically and does NOT refetch the list on success", async () => {
    // The optimistic patch is already the final state, and the realtime UPDATE
    // handler (use-notifications.ts) swaps in the server row. A refetch here
    // re-read all 30 rows per click and could flicker a queued second
    // mark-read back to unread.
    const { result, invalidate, cached } = setup({
      notifications: [row("n1"), row("n2")],
    });

    act(() => {
      void result.current.markRead("n1");
    });

    await waitFor(() =>
      expect(markNotificationRead).toHaveBeenCalledWith({
        notificationId: "n1",
      }),
    );
    await waitFor(() =>
      expect(cached()?.notifications[0].read_at).toBeTruthy(),
    );
    // Let onSuccess run before asserting what it did not do.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cached()?.notifications[1].read_at).toBeNull();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("returns a promise for markRead that waits for the write, even on failure", async () => {
    const write = Promise.withResolvers<{ ok: false; error: string }>();
    markNotificationRead.mockReturnValue(write.promise);
    const { result } = setup({ notifications: [row("n1")] });
    const done = result.current.markRead("n1");
    expect(done).toBeInstanceOf(Promise);
    await act(async () => {
      write.resolve({ ok: false, error: "offline" });
      await expect(done).resolves.toBeUndefined();
    });
  });

  it("marks all read optimistically and does NOT refetch the list on success", async () => {
    const { result, invalidate, cached } = setup({
      notifications: [row("n1"), row("n2"), row("n3", "2026-01-01T00:00:00Z")],
    });

    act(() => result.current.markAllRead());

    await waitFor(() => expect(markAllNotificationsRead).toHaveBeenCalled());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cached()?.notifications.every((n) => n.read_at)).toBe(true);
    // An already-read row keeps its real server timestamp.
    expect(cached()?.notifications[2].read_at).toBe("2026-01-01T00:00:00Z");
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("DOES refetch when there was no cached list to patch", async () => {
    // Nothing optimistic happened, and `cancelQueries` may have dropped the
    // list's initial load — a refetch is then the only way the list arrives.
    const { result, invalidate } = setup();

    act(() => result.current.markAllRead());

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY }),
    );
  });

  it("rolls the optimistic patch back when the action fails", async () => {
    markNotificationRead.mockResolvedValue({ ok: false, error: "nope" });
    const { result, invalidate, cached } = setup({
      notifications: [row("n1")],
    });

    act(() => {
      void result.current.markRead("n1");
    });

    await waitFor(() => expect(markNotificationRead).toHaveBeenCalled());
    await waitFor(() => expect(cached()?.notifications[0].read_at).toBeNull());
    expect(invalidate).not.toHaveBeenCalled();
  });
});

const mention = (id: string, updateId: string): AppNotification => ({
  ...row(id),
  recipient_id: USER,
  item_id: "item",
  kind: "mention",
  update_id: updateId,
});

describe("useMarkItemMentionsRead", () => {
  it("waits for the bell cache and the visible tab, batches only shown unread mentions, and handles later arrivals", async () => {
    const { qc, wrapper, invalidate, cached } = setup();
    const updates = [{ id: "u1" }, { id: "u2" }];
    const { rerender } = renderHook(
      (itemId: string | null) => useMarkItemMentionsRead(USER, itemId, updates),
      { wrapper, initialProps: null as string | null },
    );
    const notifications: AppNotification[] = [
      mention("n1", "u1"),
      mention("n2", "u2"),
      mention("n3", "unseen"),
      { ...mention("n4", "u1"), item_id: "different" },
      { ...mention("n5", "u1"), kind: "assigned" },
      { ...mention("n6", "u1"), read_at: "already read" },
    ];
    await act(async () => {
      qc.setQueryData(KEY, { notifications });
    });
    expect(markItemMentionsRead).not.toHaveBeenCalled();
    rerender("item");
    await waitFor(() =>
      expect(markItemMentionsRead).toHaveBeenCalledWith({
        itemId: "item",
        notificationIds: ["n1", "n2"],
      }),
    );
    expect(cached()?.notifications.map((n) => !!n.read_at)).toEqual([
      true,
      true,
      false,
      false,
      false,
      true,
    ]);
    rerender("item");
    expect(markItemMentionsRead).toHaveBeenCalledTimes(1);
    await act(async () => {
      qc.setQueryData(KEY, {
        notifications: [mention("n7", "u2"), ...cached()!.notifications],
      });
    });
    await waitFor(() =>
      expect(markItemMentionsRead).toHaveBeenLastCalledWith({
        itemId: "item",
        notificationIds: ["n7"],
      }),
    );
    expect(fetchNotifications).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("sends a single write on mount even under strict mode", async () => {
    const { wrapper } = setup({ notifications: [mention("n1", "u1")] });
    renderHook(() => useMarkItemMentionsRead(USER, "item", [{ id: "u1" }]), {
      wrapper,
      reactStrictMode: true,
    });
    await waitFor(() => expect(markItemMentionsRead).toHaveBeenCalled());
    expect(markItemMentionsRead).toHaveBeenCalledTimes(1);
  });

  it("rolls back only its own rows on failure, without dropping a new arrival or retrying on every render", async () => {
    const { qc, wrapper, cached } = setup({
      notifications: [mention("n1", "u1")],
    });
    const write = Promise.withResolvers<{ ok: false; error: string }>();
    markItemMentionsRead.mockReturnValue(write.promise);
    const { rerender } = renderHook(
      () => useMarkItemMentionsRead(USER, "item", [{ id: "u1" }]),
      { wrapper },
    );
    await waitFor(() =>
      expect(cached()?.notifications[0].read_at).toBeTruthy(),
    );
    await act(async () => {
      qc.setQueryData(KEY, {
        notifications: [mention("new", "u2"), ...cached()!.notifications],
      });
      write.resolve({ ok: false, error: "failed" });
    });
    await waitFor(() =>
      expect(cached()?.notifications.map((n) => [n.id, n.read_at])).toEqual([
        ["new", null],
        ["n1", null],
      ]),
    );
    rerender();
    expect(markItemMentionsRead).toHaveBeenCalledTimes(1);
  });
});
