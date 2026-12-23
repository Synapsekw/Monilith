import { describe, expect, it, vi, beforeEach } from "vitest";
import { fakeResolvedModel } from "@/test/adapter-fakes";

vi.mock("@/lib/auth/session", () => ({
  requireUser: vi.fn(async () => ({ id: "u1" })),
}));
vi.mock("@/lib/org/active", () => ({
  resolveActiveOrg: vi.fn(async () => ({ id: "org1" })),
}));
vi.mock("@/lib/org/visible-roster", () => ({
  listVisibleWorkspaces: vi.fn(async () => [{ id: "ws1" }]),
}));
vi.mock("@/lib/workspaces/active", () => ({
  getActiveWorkspaceId: vi.fn(async () => "ws1"),
}));
vi.mock("@/lib/ai/entitlement", () => ({
  requireAiEntitlement: vi.fn(async () => undefined),
  getAiEntitlement: vi.fn(async () => ({ mode: "managed" })),
}));
vi.mock("@/lib/ai/gateway", () => ({
  runAi: vi.fn(
    async (_a: unknown, fn: (r: unknown) => Promise<{ result: unknown }>) =>
      (
        await fn({
          provider: "anthropic",
          apiKey: "k",
          model: fakeResolvedModel(),
        })
      ).result,
  ),
}));
const GROWN_TRANSCRIPT = [
  { role: "user", content: "make a Backlog group" },
  { role: "assistant", content: [{ type: "text", text: "done" }] },
];
vi.mock("./propose", () => ({
  proposeLoop: vi.fn(async () => ({
    actions: [
      {
        kind: "create_group",
        boardId: "b1",
        name: "Backlog",
        summary: "s",
        warnings: [],
      },
    ],
    usage: { inputTokens: 1, outputTokens: 1 },
    messages: GROWN_TRANSCRIPT,
  })),
}));
// executeAction now returns the persisted result AND the transient board effect
// beside it — the rows the write produced, which never enter tool_trace.
const { executeAction } = vi.hoisted(() => ({
  executeAction: vi.fn(async () => ({
    result: { ok: true },
    effect: {
      kind: "group_created",
      boardId: "b1",
      group: { id: "g9", board_id: "b1" },
    },
  })),
}));
vi.mock("./execute", () => ({ executeAction }));

const { claimProposal } = vi.hoisted(() => ({
  claimProposal: vi.fn(
    async (): Promise<{ ok: true } | { ok: false; error: string }> => ({
      ok: true,
    }),
  ),
}));
vi.mock("@/lib/ai/proposal-claim", () => ({ claimProposal }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));

import { proposeActions, executeActions } from "./actions";

const PROPOSAL = "44444444-4444-4444-8444-444444444444";

beforeEach(() => vi.clearAllMocks());

describe("proposeActions", () => {
  it("gates entitlement then returns actions", async () => {
    const { requireAiEntitlement } = await import("@/lib/ai/entitlement");
    const res = await proposeActions({ instruction: "make a Backlog group" });
    expect(requireAiEntitlement).toHaveBeenCalledWith(
      "org1",
      "conversational_action",
    );
    expect(res).toEqual({
      ok: true,
      data: {
        proposals: [
          {
            proposalId: expect.stringMatching(/^[0-9a-f-]{36}$/),
            action: expect.objectContaining({ kind: "create_group" }),
          },
        ],
        clarification: undefined,
        history: GROWN_TRANSCRIPT,
      },
    });
  });

  it("gives independently approvable changes distinct one-use IDs", async () => {
    const { proposeLoop } = await import("./propose");
    const first = {
      kind: "create_group" as const,
      boardId: "b1",
      name: "Review",
      summary: "Add Review",
      warnings: [],
    };
    const second = { ...first, name: "Done", summary: "Add Done" };
    vi.mocked(proposeLoop).mockResolvedValueOnce({
      model: "test-model",
      actions: [first, second],
      messages: [],
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    const res = await proposeActions({
      instruction: "Create Review and Done groups",
    });
    if (!res.ok) throw new Error(res.error);
    const [review, done] = res.data.proposals;
    expect(review.action).toEqual(first);
    expect(done.action).toEqual(second);
    expect(done.proposalId).not.toEqual(review.proposalId);
    expect(done.proposalId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects a too-short instruction before any spend", async () => {
    const { requireAiEntitlement } = await import("@/lib/ai/entitlement");
    const res = await proposeActions({ instruction: "x" });
    expect(res.ok).toBe(false);
    expect(requireAiEntitlement).not.toHaveBeenCalled();
  });

  it("threads a prior transcript into proposeLoop and returns the grown one", async () => {
    const { proposeLoop } = await import("./propose");
    const history = [
      { role: "user", content: "create task Ship v2" },
      { role: "assistant", content: [{ type: "text", text: "Which board?" }] },
    ];
    const res = await proposeActions({
      instruction: "the Roadmap board",
      history,
    });
    expect(vi.mocked(proposeLoop).mock.calls[0][0].messages).toEqual(history);
    expect(res.ok && res.data.history).toEqual(GROWN_TRANSCRIPT);
  });

  it("degrades malformed history to a fresh start (no seed messages)", async () => {
    const { proposeLoop } = await import("./propose");
    const res = await proposeActions({
      instruction: "create task X",
      history: [{ role: "system", content: "nope" }] as never,
    });
    expect(res.ok).toBe(true);
    expect(vi.mocked(proposeLoop).mock.calls[0][0].messages).toBeUndefined();
  });

  it("refuses past the 5-turn cap before any spend", async () => {
    const { requireAiEntitlement } = await import("@/lib/ai/entitlement");
    const { proposeLoop } = await import("./propose");
    const history = Array.from({ length: 5 }, () => ({
      role: "user" as const,
      content: "reply",
    }));
    const res = await proposeActions({ instruction: "one more", history });
    expect(res.ok).toBe(false);
    expect(requireAiEntitlement).not.toHaveBeenCalled();
    expect(proposeLoop).not.toHaveBeenCalled();
  });
});

describe("executeActions", () => {
  it("re-validates and rejects a tampered action", async () => {
    const res = await executeActions({
      proposalId: PROPOSAL,
      actions: [{ kind: "wipe_db" } as never],
    });
    expect(res.ok).toBe(false);
    expect(executeAction).not.toHaveBeenCalled();
  });

  it("runs each valid action", async () => {
    const res = await executeActions({
      proposalId: PROPOSAL,
      actions: [
        {
          kind: "create_group",
          boardId: "b1",
          name: "Backlog",
          summary: "s",
          warnings: [],
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.results).toEqual([{ ok: true }]);
    expect(executeAction).toHaveBeenCalledTimes(1);
  });

  it("returns the board effects alongside the persisted results", async () => {
    const res = await executeActions({
      proposalId: PROPOSAL,
      actions: [
        {
          kind: "create_group",
          boardId: "b1",
          name: "Doing",
          summary: "s",
          warnings: [],
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.results).toEqual([{ ok: true }]);
    expect(res.data.effects).toHaveLength(1);
    expect(res.data.effects[0]?.kind).toBe("group_created");
  });

  it("drops the null effect of an action that produced no rows", async () => {
    executeAction.mockResolvedValueOnce({
      result: { ok: false, error: "nope" },
      effect: null,
    } as never);
    const res = await executeActions({
      proposalId: PROPOSAL,
      actions: [
        {
          kind: "create_group",
          boardId: "b1",
          name: "Doing",
          summary: "s",
          warnings: [],
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.results).toEqual([{ ok: false, error: "nope" }]);
    expect(res.data.effects).toEqual([]);
  });

  it("refuses to execute when the org has AI turned off", async () => {
    const { getAiEntitlement } = await import("@/lib/ai/entitlement");
    vi.mocked(getAiEntitlement).mockResolvedValueOnce({ mode: "off" } as never);
    const res = await executeActions({
      proposalId: PROPOSAL,
      actions: [
        {
          kind: "create_group",
          boardId: "b1",
          name: "Backlog",
          summary: "s",
          warnings: [],
        },
      ],
    });
    expect(res.ok).toBe(false);
    expect(executeAction).not.toHaveBeenCalled();
  });

  it("runs nothing when the proposal was already claimed", async () => {
    claimProposal.mockResolvedValueOnce({ ok: false, error: "handled" });
    const res = await executeActions({
      proposalId: PROPOSAL,
      actions: [
        {
          kind: "create_group",
          boardId: "b1",
          name: "Backlog",
          summary: "s",
          warnings: [],
        },
      ],
    });
    expect(res).toEqual({ ok: false, error: "handled" });
    expect(claimProposal).toHaveBeenCalledWith(expect.anything(), {
      proposalId: PROPOSAL,
      orgId: "org1",
      decision: "applied",
    });
    expect(executeAction).not.toHaveBeenCalled();
  });
});
