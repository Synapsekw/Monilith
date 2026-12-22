import { describe, it, expect, vi, beforeEach } from "vitest";
import { addUpdateCore } from "./update-core";

const from = vi.fn();
const rpc = vi.fn();
const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from, rpc, auth: { getUser } }),
}));
// The actor comes from the session helper (`getClaims()` — a LOCAL JWKS verify),
// never from `supabase.auth.getUser()` (a network round-trip to Supabase Auth
// on every call). `getUser` above is that network call: it stays wired into the
// client mock only so the tests can assert it is never reached.
const sessionGetUser = vi.fn();
vi.mock("@/lib/auth/session", () => ({ getUser: () => sessionGetUser() }));

import {
  addUpdate,
  deleteUpdate,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/collaboration/actions";

const ITEM = "11111111-1111-4111-8111-111111111111";
const UPD = "22222222-2222-4222-8222-222222222222";
const USER = "99999999-9999-4999-8999-999999999999";

beforeEach(() => {
  from.mockReset();
  rpc.mockReset();
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: USER } }, error: null });
  sessionGetUser.mockReset().mockResolvedValue({ id: USER });
});

describe("addUpdate", () => {
  it("rejects invalid input without touching the db", async () => {
    const res = await addUpdate({ itemId: "bad", text: "" });
    expect(res.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("derives org/board from the item then inserts the update", async () => {
    const insert = vi.fn().mockReturnValue({
      select: () => ({
        single: async () => ({ data: { id: UPD }, error: null }),
      }),
    });
    from.mockImplementation((table: string) => {
      if (table === "items") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { org_id: "org", board_id: "board" },
                error: null,
              }),
            }),
          }),
        } as never;
      }
      if (table === "item_updates") return { insert } as never;
      return {} as never;
    });
    const res = await addUpdate({ itemId: ITEM, text: "hello" });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        org_id: "org",
        board_id: "board",
        item_id: ITEM,
        author_id: USER,
        body: { text: "hello", mentions: [] },
        body_text: "hello",
      }),
    );
    expect(res).toEqual({
      ok: true,
      data: { updateId: UPD },
    });
  });

  it("posts a body naming a former agent handle without querying user_agents", async () => {
    const fromSpy = from;
    fromSpy.mockImplementation((table: string) => {
      if (table === "items")
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { org_id: "org", board_id: "board" },
                error: null,
              }),
            }),
          }),
        } as never;
      if (table === "item_updates")
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: UPD }, error: null }),
            }),
          }),
        } as never;
      return {} as never;
    });
    const result = await addUpdate({ itemId: ITEM, text: "@ops take a look" });
    expect(fromSpy).not.toHaveBeenCalledWith("user_agents");
    expect(result).toEqual({
      ok: true,
      data: { updateId: expect.any(String) },
    });
  });

  it("fails when the item is not visible", async () => {
    from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
      }),
    }));
    const res = await addUpdate({ itemId: ITEM, text: "hello" });
    expect(res).toEqual({ ok: false, error: "Item not found." });
  });

  it("drops a mention of someone else's Mono and notifies no Mono", async () => {
    const MONO_MINE = "33333333-3333-4333-8333-333333333333";
    const MONO_THEIRS = "44444444-4444-4444-8444-444444444444";
    const updInsert = vi.fn().mockReturnValue({
      select: () => ({
        single: async () => ({ data: { id: UPD }, error: null }),
      }),
    });
    const notifInsert = vi.fn(async () => ({ error: null }));
    from.mockImplementation((table: string) => {
      if (table === "items")
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { org_id: "org", board_id: "board" },
                error: null,
              }),
            }),
          }),
        } as never;
      if (table === "monos")
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({
                data: [
                  { user_id: MONO_MINE, owner_id: USER },
                  { user_id: MONO_THEIRS, owner_id: "someone-else" },
                ],
                error: null,
              }),
            }),
          }),
        } as never;
      if (table === "item_updates") return { insert: updInsert } as never;
      if (table === "notifications") return { insert: notifInsert } as never;
      return {} as never;
    });
    await addUpdate({
      itemId: ITEM,
      text: "@Nova @Pip",
      mentions: [
        { kind: "mono", userId: MONO_MINE },
        { kind: "mono", userId: MONO_THEIRS },
      ],
    });
    expect(updInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          text: "@Nova @Pip",
          mentions: [{ kind: "mono", userId: MONO_MINE }],
        },
      }),
    );
    expect(notifInsert).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("addUpdate Mono id hardening", () => {
  it("drops a user-kind mention whose id is a Mono", async () => {
    const MONO = "44444444-4444-4444-8444-444444444444";
    const PERSON = "55555555-5555-4555-8555-555555555555";
    const updInsert = vi.fn().mockReturnValue({
      select: () => ({
        single: async () => ({ data: { id: UPD }, error: null }),
      }),
    });
    const notifInsert = vi.fn(async () => ({ error: null }));
    rpc.mockReturnValue({
      select: async () => ({ data: [{ user_id: PERSON }], error: null }),
    });
    from.mockImplementation((table: string) => {
      if (table === "items")
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { org_id: "org", board_id: "board" },
                error: null,
              }),
            }),
          }),
        } as never;
      if (table === "monos")
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({
                data: [{ user_id: MONO, owner_id: USER }],
                error: null,
              }),
            }),
          }),
        } as never;
      if (table === "item_updates") return { insert: updInsert } as never;
      if (table === "notifications") return { insert: notifInsert } as never;
      return {} as never;
    });
    await addUpdate({
      itemId: ITEM,
      text: "@Nova @Ben",
      mentions: [
        { kind: "user", userId: MONO },
        { kind: "user", userId: PERSON },
      ],
    });
    expect(rpc).toHaveBeenCalledWith("board_mentionable_users", {
      p_board_id: "board",
      p_user_ids: [MONO, PERSON],
    });
    expect(from).not.toHaveBeenCalledWith("monos");
    expect(updInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          text: "@Nova @Ben",
          mentions: [{ kind: "user", userId: PERSON }],
        },
      }),
    );
    expect(notifInsert).toHaveBeenCalledWith([
      expect.objectContaining({ recipient_id: PERSON }),
    ]);
  });

  it("skips the Mono read when nothing is mentioned", async () => {
    from.mockImplementation((table: string) => {
      if (table === "items")
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { org_id: "org", board_id: "board" },
                error: null,
              }),
            }),
          }),
        } as never;
      if (table === "item_updates")
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: UPD }, error: null }),
            }),
          }),
        } as never;
      return {} as never;
    });
    await addUpdate({ itemId: ITEM, text: "hi" });
    expect(from).not.toHaveBeenCalledWith("monos");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("deleteUpdate", () => {
  it("deletes by id and returns ok", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    from.mockImplementation(() => ({ delete: () => ({ eq }) }));
    const res = await deleteUpdate({ updateId: UPD });
    expect(eq).toHaveBeenCalledWith("id", UPD);
    expect(res).toEqual({ ok: true, data: undefined });
  });
});

describe("addUpdate mention fan-out", () => {
  const OTHER = "33333333-3333-4333-8333-333333333333";
  const REMOVED = "55555555-5555-4555-8555-555555555555";

  function mockTables(
    notifInsert: ReturnType<typeof vi.fn>,
    monos: { user_id: string; owner_id: string }[] = [],
  ) {
    const updInsert = vi.fn().mockReturnValue({
      select: () => ({
        single: async () => ({ data: { id: UPD }, error: null }),
      }),
    });
    rpc.mockReturnValue({
      select: async () => ({
        data: [{ user_id: OTHER }, { user_id: USER }],
        error: null,
      }),
    });
    from.mockImplementation((table: string) => {
      if (table === "items")
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { org_id: "org", board_id: "board" },
                error: null,
              }),
            }),
          }),
        } as never;
      if (table === "monos")
        return {
          select: () => ({
            eq: () => ({ in: async () => ({ data: monos, error: null }) }),
          }),
        } as never;
      if (table === "item_updates") return { insert: updInsert } as never;
      if (table === "notifications") return { insert: notifInsert } as never;
      return {} as never;
    });
    return updInsert;
  }

  it("keeps only active board readers when a mention goes stale, preserving text", async () => {
    const notifInsert = vi.fn().mockResolvedValue({ error: null });
    const updInsert = mockTables(notifInsert);
    const text = "hi @Ben @Remy @Ben";
    const ben = { kind: "user" as const, userId: OTHER };
    await addUpdate({
      itemId: ITEM,
      text,
      mentions: [ben, { kind: "user", userId: REMOVED }, ben],
    });
    expect(rpc).toHaveBeenCalledWith("board_mentionable_users", {
      p_board_id: "board",
      p_user_ids: [OTHER, REMOVED],
    });
    expect(updInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { text, mentions: [ben, ben] },
        body_text: text,
      }),
    );
    expect(notifInsert).toHaveBeenCalledWith([
      expect.objectContaining({ recipient_id: OTHER }),
    ]);
  });

  it("preserves labels and the author's own Mono alongside eligible people", async () => {
    const MONO = "44444444-4444-4444-8444-444444444444";
    const notifInsert = vi.fn().mockResolvedValue({ error: null });
    const updInsert = mockTables(notifInsert, [
      { user_id: MONO, owner_id: USER },
    ]);
    const text = "hi @Ben @Nova @Remy";
    const ben = { kind: "user" as const, userId: OTHER, label: "Ben" };
    const nova = { kind: "mono" as const, userId: MONO, label: "Nova" };
    await addUpdateCore(
      { from, rpc } as never,
      {
        itemId: ITEM,
        text,
        mentions: [ben, nova, { kind: "user", userId: REMOVED }],
      },
      USER,
    );
    expect(updInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { text, mentions: [ben, nova] },
        body_text: text,
      }),
    );
    expect(rpc).toHaveBeenCalledWith("board_mentionable_users", {
      p_board_id: "board",
      p_user_ids: [OTHER, REMOVED],
    });
    expect(notifInsert).toHaveBeenCalledWith([
      expect.objectContaining({ recipient_id: OTHER }),
    ]);
  });

  it("posts the text without tagging or notifying anyone when the roster check fails", async () => {
    const notifInsert = vi.fn().mockResolvedValue({ error: null });
    const updInsert = mockTables(notifInsert);
    rpc.mockReturnValue({
      select: async () => ({ data: null, error: { message: "unavailable" } }),
    });
    const res = await addUpdate({
      itemId: ITEM,
      text: "@Ben",
      mentions: [{ kind: "user", userId: OTHER }],
    });
    expect(res.ok).toBe(true);
    expect(updInsert).toHaveBeenCalledWith(
      expect.objectContaining({ body: { text: "@Ben", mentions: [] } }),
    );
    expect(notifInsert).not.toHaveBeenCalled();
  });

  it("inserts one notification per mention, excluding the author", async () => {
    const notifInsert = vi.fn().mockResolvedValue({ error: null });
    mockTables(notifInsert);
    await addUpdate({
      itemId: ITEM,
      text: "hi @x @me",
      mentions: [
        { kind: "user", userId: OTHER },
        { kind: "user", userId: USER },
      ],
    });
    expect(notifInsert).toHaveBeenCalledTimes(1);
    expect(notifInsert).toHaveBeenCalledWith([
      expect.objectContaining({
        org_id: "org",
        recipient_id: OTHER,
        actor_id: USER,
        kind: "mention",
        board_id: "board",
        item_id: ITEM,
        update_id: UPD,
      }),
    ]);
  });

  it("rejects more than 20 mentions before any insert", async () => {
    const notifInsert = vi.fn();
    mockTables(notifInsert);
    const res = await addUpdate({
      itemId: ITEM,
      text: "spam",
      mentions: Array.from({ length: 21 }, () => ({
        kind: "user" as const,
        userId: OTHER,
      })),
    });
    expect(res.ok).toBe(false);
    expect(notifInsert).not.toHaveBeenCalled();
  });

  it("does not touch notifications when there are no mentions", async () => {
    const notifInsert = vi.fn();
    mockTables(notifInsert);
    await addUpdate({ itemId: ITEM, text: "no mentions" });
    expect(notifInsert).not.toHaveBeenCalled();
  });

  it("returns ok but logs when the mention notification insert fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const notifInsert = vi
      .fn()
      .mockResolvedValue({ error: { message: "insert denied" } });
    mockTables(notifInsert);
    const res = await addUpdate({
      itemId: ITEM,
      text: "hi",
      mentions: [{ kind: "user", userId: OTHER }],
    });

    expect(res).toEqual({
      ok: true,
      data: { updateId: UPD },
    });
    expect(spy).toHaveBeenCalledWith(
      "[notifications] mention fan-out failed",
      expect.objectContaining({
        itemId: ITEM,
        recipients: 1,
        error: "insert denied",
      }),
    );
    spy.mockRestore();
  });
});

describe("markNotificationRead", () => {
  it("updates read_at by id (RLS scopes to recipient)", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    from.mockImplementation(() => ({ update }) as never);
    const res = await markNotificationRead({ notificationId: UPD });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ read_at: expect.any(String) }),
    );
    expect(eq).toHaveBeenCalledWith("id", UPD);
    expect(res).toEqual({ ok: true, data: undefined });
  });
});

describe("markAllNotificationsRead", () => {
  function unreadUpdateChain() {
    const is = vi.fn().mockResolvedValue({ error: null });
    const eq = vi.fn().mockReturnValue({ is });
    const update = vi.fn().mockReturnValue({ eq });
    from.mockImplementation(() => ({ update }) as never);
    return { update, eq, is };
  }

  it("marks the session user's unread rows read, with no Auth round-trip", async () => {
    const { update, eq, is } = unreadUpdateChain();
    const res = await markAllNotificationsRead();
    expect(res).toEqual({ ok: true, data: undefined });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ read_at: expect.any(String) }),
    );
    expect(eq).toHaveBeenCalledWith("recipient_id", USER);
    expect(is).toHaveBeenCalledWith("read_at", null);
    expect(getUser).not.toHaveBeenCalled();
  });

  it("refuses when there is no session, without writing", async () => {
    sessionGetUser.mockResolvedValue(null);
    const { update } = unreadUpdateChain();
    const res = await markAllNotificationsRead();
    expect(res).toEqual({ ok: false, error: "Not authenticated." });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("addUpdate actor resolution", () => {
  it("refuses when there is no session, before reading the item", async () => {
    sessionGetUser.mockResolvedValue(null);
    const res = await addUpdate({ itemId: ITEM, text: "hi" });
    expect(res).toEqual({ ok: false, error: "Not authenticated." });
    expect(from).not.toHaveBeenCalled();
  });

  it("never makes the Supabase Auth network call to learn the author", async () => {
    // Posting a comment is a hot path; the author id is all it needs, and the
    // locally verified claims already carry it.
    from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
      }),
    }));
    await addUpdate({ itemId: ITEM, text: "hi" });
    expect(sessionGetUser).toHaveBeenCalledTimes(1);
    expect(getUser).not.toHaveBeenCalled();
  });
});
