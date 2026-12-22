import { describe, it, expect, vi, beforeEach } from "vitest";

const rpc = vi.fn();
const from = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc, from }),
}));
// `cacheLife`/`cacheTag` are imported (not called) by `@/lib/org/queries-cached`,
// which `@/lib/portfolios/queries` pulls in transitively — a bare
// `{ revalidatePath }` mock makes that import fail to link.
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

const getActiveOrgId = vi.fn(async () => ORG_ID);
vi.mock("@/lib/org/active", () => ({
  getActiveOrgId: () => getActiveOrgId(),
}));

import {
  createPortfolio,
  addBoardsToPortfolio,
  deletePortfolio,
  getPortfolioOverdueItems,
  removePortfolioBoard,
  restorePortfolioBoard,
  updatePortfolio,
  updatePortfolioPlacement,
  getStatusColumnsForBoard,
} from "@/lib/portfolios/actions";

const ORG_ID = "55555555-5555-4555-8555-555555555555";
const PORTFOLIO_ID = "11111111-1111-4111-8111-111111111111";
const BOARD_ID = "22222222-2222-4222-8222-222222222222";
const PLACEMENT_ID = "33333333-3333-4333-8333-333333333333";
const COLUMN_ID = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
});

/** `.delete().eq("id", …).select("id")` on `portfolio_boards`. `matched: false`
 *  is what RLS answers for a row the caller may not write: no row, no error. */
function deleteChain(
  error: unknown,
  onDelete?: (id: unknown) => void,
  matched = true,
) {
  return (table: string) => {
    if (table !== "portfolio_boards") return {} as never;
    return {
      delete: () => ({
        eq: (_col: string, id: unknown) => ({
          select: async () => {
            onDelete?.(id);
            return { data: error ? null : matched ? [{ id }] : [], error };
          },
        }),
      }),
    } as never;
  };
}

/** `.update(patch).eq("id", …).select("id")`. */
function updateChain(
  error: unknown,
  onUpdate?: (patch: unknown) => void,
  { matched = true, on = "portfolio_boards" } = {},
) {
  return (table: string) => {
    if (table !== on) return {} as never;
    return {
      update: (patch: unknown) => ({
        eq: (_col: string, id: unknown) => ({
          select: async () => {
            onUpdate?.(patch);
            return { data: error ? null : matched ? [{ id }] : [], error };
          },
        }),
      }),
    } as never;
  };
}

/**
 * `getBoardStatusColumns`' read:
 * `.select("id, name, kind, settings").eq("board_id", …).eq("kind", "status").order("position", …)`.
 */
function columnsChain(result: { data: unknown; error: unknown }) {
  return (table: string) => {
    if (table !== "columns") return {} as never;
    return {
      select: () => ({
        eq: () => ({
          eq: () => ({ order: async () => result }),
        }),
      }),
    } as never;
  };
}

describe("createPortfolio", () => {
  it("rejects a blank name without calling the RPC", async () => {
    const res = await createPortfolio({ name: "   " });
    expect(res.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("creates in the active org and returns the row", async () => {
    const portfolio = { id: PORTFOLIO_ID, name: "Q3" };
    rpc.mockResolvedValue({ data: portfolio, error: null });
    const res = await createPortfolio({ name: "  Q3  " });
    // The schema trims, so the RPC sees the trimmed name.
    expect(rpc).toHaveBeenCalledWith("create_portfolio", {
      p_name: "Q3",
      p_org_id: ORG_ID,
    });
    expect(res).toEqual({
      ok: true,
      data: { portfolio, notAdded: [], descriptionLost: false },
    });
  });

  it("fails without calling the RPC when there is no active org", async () => {
    getActiveOrgId.mockResolvedValueOnce("");
    const res = await createPortfolio({ name: "Q3" });
    expect(res).toEqual({ ok: false, error: "No organization." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("surfaces an RPC error as a typed failure", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await createPortfolio({ name: "Q3" });
    expect(res).toEqual({ ok: false, error: "boom" });
  });
});

const OTHER_BOARD = "66666666-6666-4666-8666-666666666666";

/** The portfolio head read plus the boards read `addBoardsToPortfolio` makes. */
function addClient(boards: unknown[]) {
  return (table: string) => {
    const result =
      table === "portfolios"
        ? { data: { org_id: ORG_ID }, error: null }
        : { data: boards, error: null };
    const chain: Record<string, unknown> = {
      maybeSingle: async () => result,
      then: (f: (r: typeof result) => unknown) =>
        Promise.resolve(result).then(f),
    };
    for (const m of ["select", "eq", "in"]) chain[m] = () => chain;
    return chain as never;
  };
}
const statusColumn = {
  id: COLUMN_ID,
  name: "Status",
  kind: "status",
  position: 0,
  settings: {
    options: [
      { id: "o1", label: "Working", color: "#111111" },
      { id: "o2", label: "Done", color: "#222222" },
    ],
  },
};
const guessing = {
  work_status_column_id: null,
  work_done_option_ids: null,
  work_due_column_id: null,
};

describe("addBoardsToPortfolio", () => {
  it("rejects an empty or invalid choice without touching the DB", async () => {
    for (const boardIds of [[], ["nope"]]) {
      const res = await addBoardsToPortfolio({
        portfolioId: PORTFOLIO_ID,
        boardIds,
      });
      expect(res.ok).toBe(false);
    }
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("starts from the board's own done rule: guessed, or as configured", async () => {
    from.mockImplementation(
      addClient([
        { id: BOARD_ID, ...guessing, columns: [statusColumn] },
        {
          id: OTHER_BOARD,
          ...guessing,
          work_status_column_id: COLUMN_ID,
          work_done_option_ids: ["o1"],
          columns: [statusColumn],
        },
      ]),
    );
    rpc.mockResolvedValue({ data: { id: PLACEMENT_ID }, error: null });
    const res = await addBoardsToPortfolio({
      portfolioId: PORTFOLIO_ID,
      boardIds: [BOARD_ID, OTHER_BOARD],
    });
    expect(res).toEqual({ ok: true, data: { added: 2, failed: [] } });
    expect(rpc.mock.calls.map(([, args]) => args)).toEqual([
      {
        p_portfolio_id: PORTFOLIO_ID,
        p_board_id: BOARD_ID,
        p_done_column_id: COLUMN_ID,
        p_done_option_ids: ["o2"],
      },
      {
        p_portfolio_id: PORTFOLIO_ID,
        p_board_id: OTHER_BOARD,
        p_done_column_id: COLUMN_ID,
        p_done_option_ids: ["o1"],
      },
    ]);
  });

  it("adds what it can and names the rest", async () => {
    // The second board is not readable or sits in another organisation: the
    // read, scoped to the portfolio's organisation, does not return it.
    from.mockImplementation(
      addClient([{ id: BOARD_ID, ...guessing, columns: [] }]),
    );
    rpc.mockResolvedValue({ data: { id: PLACEMENT_ID }, error: null });
    const res = await addBoardsToPortfolio({
      portfolioId: PORTFOLIO_ID,
      boardIds: [OTHER_BOARD, BOARD_ID],
    });
    expect(res).toMatchObject({
      ok: true,
      data: { added: 1, failed: [{ boardId: OTHER_BOARD }] },
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("updatePortfolio and deletePortfolio", () => {
  it("saves the name and clears an empty description", async () => {
    const onUpdate = vi.fn();
    from.mockImplementation(updateChain(null, onUpdate, { on: "portfolios" }));
    const res = await updatePortfolio({
      portfolioId: PORTFOLIO_ID,
      name: " Launch ",
      description: "  ",
    });
    expect(onUpdate).toHaveBeenCalledWith({
      name: "Launch",
      description: null,
    });
    expect(res.ok).toBe(true);
  });

  it("asks for a name in words", async () => {
    expect(
      await updatePortfolio({
        portfolioId: PORTFOLIO_ID,
        name: " ",
        description: null,
      }),
    ).toEqual({ ok: false, error: "Give the portfolio a name." });
  });

  it("reports a write the database hid instead of claiming success", async () => {
    from.mockImplementation(
      updateChain(null, undefined, { on: "portfolios", matched: false }),
    );
    expect(
      await updatePortfolio({
        portfolioId: PORTFOLIO_ID,
        name: "Launch",
        description: null,
      }),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("cannot change this portfolio"),
    });

    from.mockImplementation(() => ({
      delete: () => ({
        eq: () => ({ select: async () => ({ data: [], error: null }) }),
      }),
    }));
    expect((await deletePortfolio({ portfolioId: PORTFOLIO_ID })).ok).toBe(
      false,
    );
  });
});

describe("restorePortfolioBoard", () => {
  const removed = {
    portfolioId: PORTFOLIO_ID,
    boardId: BOARD_ID,
    position: 2,
    ownerUserId: null,
    priority: "high" as const,
    budget: 500,
    healthOverride: "at_risk" as const,
    statusNote: "Waiting on legal",
    doneColumnId: COLUMN_ID,
    doneOptionIds: ["o2"],
  };
  const restoreClient = (error: unknown, onInsert = vi.fn()) => {
    from.mockImplementation((table: string) =>
      table === "portfolios"
        ? addClient([])("portfolios")
        : {
            insert: async (row: unknown) => {
              onInsert(row);
              return { error };
            },
          },
    );
    return onInsert;
  };

  it("puts back every field at the same position", async () => {
    const onInsert = restoreClient(null);
    expect((await restorePortfolioBoard(removed)).ok).toBe(true);
    expect(onInsert).toHaveBeenCalledWith({
      org_id: ORG_ID,
      portfolio_id: PORTFOLIO_ID,
      board_id: BOARD_ID,
      position: 2,
      owner_user_id: null,
      priority: "high",
      budget: 500,
      health_override: "at_risk",
      status_note: "Waiting on legal",
      done_column_id: COLUMN_ID,
      done_option_ids: ["o2"],
    });
  });

  it("says so when the board was added again meanwhile", async () => {
    restoreClient({ code: "23505", message: "duplicate key" });
    expect(await restorePortfolioBoard(removed)).toEqual({
      ok: false,
      error: "The board was already added again, with its fields empty.",
    });
  });
});

describe("getPortfolioOverdueItems", () => {
  it("reads one bounded page", async () => {
    rpc.mockResolvedValue({
      data: {
        total: 1,
        rows: [
          {
            item_id: "i1",
            item_name: "Contract",
            board_id: "b1",
            board_name: "Legal",
            due_on: "2026-12-01",
          },
        ],
      },
      error: null,
    });
    const res = await getPortfolioOverdueItems({ portfolioId: PORTFOLIO_ID });
    expect(rpc).toHaveBeenCalledWith(
      "portfolio_overdue_items",
      expect.objectContaining({ p_limit: 50, p_offset: 0 }),
    );
    expect(res).toEqual({
      ok: true,
      data: {
        total: 1,
        rows: [
          {
            itemId: "i1",
            itemName: "Contract",
            boardId: "b1",
            boardName: "Legal",
            dueOn: "2026-12-01",
          },
        ],
      },
    });
    expect(
      (
        await getPortfolioOverdueItems({
          portfolioId: PORTFOLIO_ID,
          limit: 101,
        })
      ).ok,
    ).toBe(false);
  });
});

describe("removePortfolioBoard", () => {
  it("rejects an invalid placement id without touching the DB", async () => {
    const res = await removePortfolioBoard({
      placementId: "nope",
      portfolioId: PORTFOLIO_ID,
    });
    expect(res.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("deletes the placement row by id", async () => {
    const onDelete = vi.fn();
    from.mockImplementation(deleteChain(null, onDelete));
    const res = await removePortfolioBoard({
      placementId: PLACEMENT_ID,
      portfolioId: PORTFOLIO_ID,
    });
    expect(from).toHaveBeenCalledWith("portfolio_boards");
    expect(onDelete).toHaveBeenCalledWith(PLACEMENT_ID);
    expect(res).toEqual({
      ok: true,
      data: { placement: { id: PLACEMENT_ID } },
    });
  });

  it("surfaces a delete error as a typed failure", async () => {
    from.mockImplementation(deleteChain({ message: "denied" }));
    const res = await removePortfolioBoard({
      placementId: PLACEMENT_ID,
      portfolioId: PORTFOLIO_ID,
    });
    expect(res).toEqual({ ok: false, error: "denied" });
  });
});

describe("updatePortfolioPlacement", () => {
  it("rejects an invalid portfolio id without touching the DB", async () => {
    const res = await updatePortfolioPlacement({
      placementId: PLACEMENT_ID,
      portfolioId: "nope",
    });
    expect(res.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("patches only the keys present on the input", async () => {
    const onUpdate = vi.fn();
    from.mockImplementation(updateChain(null, onUpdate));
    const res = await updatePortfolioPlacement({
      placementId: PLACEMENT_ID,
      portfolioId: PORTFOLIO_ID,
      priority: "high",
      ownerUserId: null,
    });
    // `budget`/`healthOverride`/`statusNote` were absent, so they must not be
    // written — an explicit `null` (ownerUserId) still clears the column.
    expect(onUpdate).toHaveBeenCalledWith({
      priority: "high",
      owner_user_id: null,
    });
    expect(res).toEqual({ ok: true, data: null });
  });

  it("saves what counts as done", async () => {
    const onUpdate = vi.fn();
    from.mockImplementation(updateChain(null, onUpdate));
    await updatePortfolioPlacement({
      placementId: PLACEMENT_ID,
      portfolioId: PORTFOLIO_ID,
      doneColumnId: COLUMN_ID,
      doneOptionIds: ["o2"],
    });
    expect(onUpdate).toHaveBeenCalledWith({
      done_column_id: COLUMN_ID,
      done_option_ids: ["o2"],
    });
  });

  it("reports a write the database hid", async () => {
    from.mockImplementation(updateChain(null, undefined, { matched: false }));
    const res = await updatePortfolioPlacement({
      placementId: PLACEMENT_ID,
      portfolioId: PORTFOLIO_ID,
      budget: 100,
    });
    expect(res.ok).toBe(false);
  });

  it("surfaces an update error as a typed failure", async () => {
    from.mockImplementation(updateChain({ message: "rls" }));
    const res = await updatePortfolioPlacement({
      placementId: PLACEMENT_ID,
      portfolioId: PORTFOLIO_ID,
      budget: 100,
    });
    expect(res).toEqual({ ok: false, error: "rls" });
  });
});

describe("getStatusColumnsForBoard", () => {
  it("rejects an invalid board id without touching the DB", async () => {
    const res = await getStatusColumnsForBoard("nope");
    expect(res).toEqual({ ok: false, error: "Invalid board" });
    expect(from).not.toHaveBeenCalled();
  });

  it("returns the board's status columns with parsed options", async () => {
    from.mockImplementation(
      columnsChain({
        data: [
          {
            id: COLUMN_ID,
            name: "Status",
            kind: "status",
            settings: {
              options: [
                { id: "o1", label: "Done", color: "green" },
                { id: "o2", label: "", color: "red" }, // invalid → whole array drops
              ],
            },
          },
        ],
        error: null,
      }),
    );
    const res = await getStatusColumnsForBoard(BOARD_ID);
    expect(res).toEqual({
      ok: true,
      data: { columns: [{ id: COLUMN_ID, name: "Status", options: [] }] },
    });
  });

  it("parses a well-formed option set", async () => {
    from.mockImplementation(
      columnsChain({
        data: [
          {
            id: COLUMN_ID,
            name: "Status",
            kind: "status",
            settings: {
              options: [{ id: "o1", label: "Done", color: "green" }],
            },
          },
        ],
        error: null,
      }),
    );
    const res = await getStatusColumnsForBoard(BOARD_ID);
    expect(res).toEqual({
      ok: true,
      data: {
        columns: [
          {
            id: COLUMN_ID,
            name: "Status",
            options: [{ id: "o1", label: "Done", color: "green" }],
          },
        ],
      },
    });
  });

  /**
   * `getBoardStatusColumns` throws on a DB failure rather than returning an
   * empty list; the action must catch it so the `ActionResult` contract holds
   * (a rejection would cross the Server Action boundary as a generic error).
   * The underlying message is preserved, not flattened to a generic string.
   */
  it("surfaces a failed columns read as a typed failure", async () => {
    from.mockImplementation(
      columnsChain({ data: null, error: { message: "db down" } }),
    );
    const res = await getStatusColumnsForBoard(BOARD_ID);
    expect(res).toEqual({
      ok: false,
      error: "Failed to load status columns: db down",
    });
  });
});
