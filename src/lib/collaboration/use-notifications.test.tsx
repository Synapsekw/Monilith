import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useNotifications } from "./use-notifications";

const handlers = new Map<string, (event: { new: unknown }) => void>();
const updates = vi.fn();
const authors = vi.fn();
const list = vi.fn();
const channel = {
  on: vi.fn(
    (
      _: string,
      { event }: { event: string },
      cb: (event: { new: unknown }) => void,
    ) => {
      handlers.set(event, cb);
      return channel;
    },
  ),
  subscribe: vi.fn(),
};
const from = vi.fn((table: string) => ({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: list,
  in: table === "item_updates" ? updates : authors,
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from,
    channel: () => channel,
    removeChannel: vi.fn(),
  }),
}));

const mention = {
  id: "n1",
  recipient_id: "viewer",
  kind: "mention",
  board_id: "b",
  item_id: "i",
  org_id: "o",
  update_id: "u1",
};
const update = {
  id: "u1",
  org_id: "o",
  author_id: "a",
  boards: { id: "b", name: "Roadmap" },
  items: { id: "i", name: "Launch" },
  body_text: "  @Mo\n   can you check? ",
};
const author = {
  id: "a",
  full_name: "  Ann Davis  ",
  email: "ann@example.test",
};

function setup(open = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook((open: boolean) => useNotifications("viewer", open), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    ),
    initialProps: open,
  });
}

beforeEach(() => {
  handlers.clear();
  from.mockClear();
  list.mockReset().mockResolvedValue({ data: [mention] });
  updates.mockReset().mockResolvedValue({ data: [update] });
  authors.mockReset().mockResolvedValue({ data: [author] });
});

describe("notification previews", () => {
  it("recovers mentions missed during a realtime disconnect", async () => {
    let status!: (event: string) => void;
    channel.subscribe.mockImplementation((callback) => {
      status = callback;
    });
    list.mockResolvedValueOnce({ data: [] });
    const { result } = setup();
    await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
    act(() => {
      status("SUBSCRIBED");
      status("CHANNEL_ERROR");
      status("SUBSCRIBED");
    });
    await waitFor(() => expect(result.current.unread).toBe(1));
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("batches only mentions in the open bell and keeps raw text and addresses out of the cache", async () => {
    list.mockResolvedValue({
      data: [
        mention,
        { ...mention, id: "n2", update_id: "u2" },
        { ...mention, id: "n3", kind: "assigned", update_id: "u3" },
      ],
    });
    updates.mockResolvedValue({
      data: [update, { ...update, id: "u2", body_text: "a".repeat(500) }],
    });
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.unread).toBe(3));
    expect(list).toHaveBeenCalledWith(30);
    expect(from).toHaveBeenCalledTimes(1);
    rerender(true);
    await waitFor(() =>
      expect(result.current.previews?.n1).toEqual({
        author: "Ann Davis",
        board: "Roadmap",
        item: "Launch",
        snippet: "@Mo can you check?",
      }),
    );
    expect(result.current.previews?.n2.snippet).toBe("a".repeat(120) + "…");
    expect(result.current.previews?.n3).toBeUndefined();
    expect(updates).toHaveBeenCalledWith("id", ["u1", "u2"]);
    expect(authors).toHaveBeenCalledWith("id", ["a", "viewer"]);
    expect(from.mock.calls.flat()).toEqual([
      "notifications",
      "item_updates",
      "profiles",
    ]);
    expect(JSON.stringify(result.current.query.data)).not.toContain(
      "can you check?",
    );
    act(() =>
      handlers.get("UPDATE")!({ new: { ...mention, read_at: "read" } }),
    );
    await waitFor(() => expect(result.current.unread).toBe(2));
    expect(result.current.previews?.n1.author).toBe("Ann Davis");
    expect(updates).toHaveBeenCalledTimes(1);
  });

  it("updates the tagged recipient's email shortcut to their new profile name", async () => {
    updates.mockResolvedValue({
      data: [
        {
          ...update,
          body_text: "Hi @mo.chen",
          mentions: [{ kind: "user", userId: "viewer", label: "@mo.chen" }],
        },
      ],
    });
    authors.mockResolvedValue({
      data: [
        author,
        { id: "viewer", full_name: "Mo Chen", email: "mo.chen@example.test" },
      ],
    });
    const { result } = setup(true);
    await waitFor(() =>
      expect(result.current.previews?.n1.snippet).toBe("Hi @Mo Chen"),
    );
  });

  it("drops the old preview when reopening after loss of access and skips author reads", async () => {
    const { result, rerender } = setup(true);
    await waitFor(() =>
      expect(result.current.previews?.n1.author).toBe("Ann Davis"),
    );
    rerender(false);
    updates.mockResolvedValue({ data: [] });
    rerender(true);
    expect(result.current.previews?.n1).toBeUndefined();
    await waitFor(() => expect(updates).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.previews).toEqual({}));
    expect(authors).toHaveBeenCalledTimes(1);
  });

  it("never attaches previews from an unrelated item or a hidden board", async () => {
    updates.mockResolvedValue({
      data: [{ ...update, items: { id: "another", name: "Hidden" } }],
    });
    const { result } = setup(true);
    await waitFor(() => expect(result.current.previews).toEqual({}));
    expect(authors).not.toHaveBeenCalled();
  });

  it("handles a realtime mention in an open bell and falls back to the email local part", async () => {
    list.mockResolvedValue({ data: [] });
    authors.mockResolvedValue({ data: [{ ...author, full_name: "   " }] });
    const { result } = setup(true);
    await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
    expect(updates).not.toHaveBeenCalled();
    act(() => handlers.get("INSERT")!({ new: mention }));
    await waitFor(() => expect(result.current.previews?.n1.author).toBe("ann"));
    expect(JSON.stringify(result.current.previews)).not.toContain(
      "@example.test",
    );
    expect(list).toHaveBeenCalledTimes(1);
  });
});
