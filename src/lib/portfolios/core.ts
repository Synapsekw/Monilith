import type { SupabaseClient } from "@supabase/supabase-js";

import type * as z from "zod";

import {
  looksDoneLabel,
  resolveWorkRule,
  type WorkTrackingSettings,
} from "@/lib/boards/work-guess";
import { boardsRefusal } from "@/lib/planning/board-org";
import { typedRpc } from "@/lib/supabase/typed-rpc";
import { optionSchema } from "@/lib/validations/boards";
import {
  addBoardSchema,
  addBoardsSchema,
  createPortfolioSchema,
  deletePortfolioSchema,
  removePlacementSchema,
  restorePlacementSchema,
  updatePlacementSchema,
  updatePortfolioSchema,
} from "@/lib/validations/portfolios";
import type { Database, Tables, TablesUpdate } from "@/types/database.types";
import { fail, type ActionResult } from "@/lib/actions/result";

/**
 * Client-injected cores for every portfolio MUTATION — one body, two
 * transports (the `"use server"` wrappers in `./actions`, and `manage_portfolio`
 * over MCP). `revalidatePath` stays in the wrapper.
 *
 * As with goals, creating takes the destination `orgId`, resolved by the
 * transport and checked by `create_portfolio` itself.
 */

type Db = SupabaseClient<Database>;

/** RLS hides rows a person may not write, so such a write matches no row and
 *  returns no error. Say so instead of reporting a success. */
const NOT_EDITABLE =
  "You cannot change this portfolio, or it no longer exists. The person who created it or an organization admin can.";

export async function createPortfolioCore(
  supabase: Db,
  orgId: string,
  input: { name: string },
): Promise<ActionResult<{ portfolio: Tables<"portfolios"> }>> {
  const parsed = createPortfolioSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");

  const { data, error } = await supabase.rpc("create_portfolio", {
    p_name: parsed.data.name,
    p_org_id: orgId,
  });
  if (error || !data)
    return fail(error?.message ?? "Could not create portfolio.");

  return { ok: true, data: { portfolio: data as Tables<"portfolios"> } };
}

type Placing = {
  portfolioId: string;
  boardId: string;
  doneColumnId: string | null;
  doneOptionIds: string[];
};
type Placed = ActionResult<{ placement: Tables<"portfolio_boards"> }>;

/** The write itself, for a board already known to belong to the portfolio's
 *  organization: the RPC does not check that. */
async function placeBoard(supabase: Db, d: Placing): Promise<Placed> {
  const { data, error } = await typedRpc(supabase, "add_portfolio_board", {
    p_portfolio_id: d.portfolioId,
    p_board_id: d.boardId,
    p_done_column_id: d.doneColumnId,
    p_done_option_ids: d.doneOptionIds,
  });
  if (error || !data) return fail(error?.message ?? "Could not add board.");
  return { ok: true, data: { placement: data as Tables<"portfolio_boards"> } };
}

export async function addBoardToPortfolioCore(
  supabase: Db,
  input: Placing,
): Promise<Placed> {
  const parsed = addBoardSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");

  const { data: portfolio, error } = await supabase
    .from("portfolios")
    .select("org_id")
    .eq("id", parsed.data.portfolioId)
    .maybeSingle();
  if (error) return fail(error.message);
  if (!portfolio) return fail(NOT_EDITABLE);
  const refusal = await boardsRefusal(supabase, portfolio.org_id, [
    parsed.data.boardId,
  ]);
  if (refusal) return fail(refusal);
  return placeBoard(supabase, parsed.data);
}

/**
 * Remove one board's PLACEMENT row. Addressed by `placementId`, not
 * `(portfolioId, boardId)`: the placement id is the row's own PK and is what
 * the portfolio UI already holds. A caller that only knows the board (MCP)
 * resolves the placement first — see `manage-portfolio.ts`. Returns the row as
 * it was deleted, so Undo can put back exactly that.
 */
export async function removePortfolioBoardCore(
  supabase: Db,
  input: { placementId: string; portfolioId: string },
): Promise<ActionResult<{ placement: Tables<"portfolio_boards"> }>> {
  const parsed = removePlacementSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");

  const { data, error } = await supabase
    .from("portfolio_boards")
    .delete()
    .eq("id", parsed.data.placementId)
    .select("*");
  if (error) return fail(error.message);
  if (!data || data.length === 0) return fail(NOT_EDITABLE);

  return { ok: true, data: { placement: data[0]! } };
}

/**
 * Patch a placement's roll-up metadata. As in `updateGoalCore`, the patch is
 * built from `"key" in input` on the RAW input — every field is nullable AND
 * optional, so "leave it alone" and "clear it" are only distinguishable there.
 */
export async function updatePortfolioPlacementCore(
  supabase: Db,
  input: {
    placementId: string;
    portfolioId: string;
    ownerUserId?: string | null;
    priority?: "low" | "medium" | "high" | "critical" | null;
    budget?: number | null;
    healthOverride?: "on_track" | "at_risk" | "off_track" | null;
    statusNote?: string | null;
    doneColumnId?: string | null;
    doneOptionIds?: string[];
  },
): Promise<ActionResult<null>> {
  const parsed = updatePlacementSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");

  const patch: TablesUpdate<"portfolio_boards"> = {};
  if ("ownerUserId" in input) patch.owner_user_id = parsed.data.ownerUserId;
  if ("priority" in input) patch.priority = parsed.data.priority;
  if ("budget" in input) patch.budget = parsed.data.budget;
  if ("healthOverride" in input)
    patch.health_override = parsed.data.healthOverride;
  if ("statusNote" in input) patch.status_note = parsed.data.statusNote;
  if ("doneColumnId" in input) patch.done_column_id = parsed.data.doneColumnId;
  if ("doneOptionIds" in input)
    patch.done_option_ids = parsed.data.doneOptionIds;

  const { data, error } = await supabase
    .from("portfolio_boards")
    .update(patch)
    .eq("id", parsed.data.placementId)
    .select("id");
  if (error) return fail(error.message);
  if (!data || data.length === 0) return fail(NOT_EDITABLE);

  return { ok: true, data: null };
}

export async function updatePortfolioCore(
  supabase: Db,
  input: z.input<typeof updatePortfolioSchema>,
): Promise<ActionResult<null>> {
  const parsed = updatePortfolioSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");

  const { data, error } = await supabase
    .from("portfolios")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
    })
    .eq("id", parsed.data.portfolioId)
    .select("id");
  if (error) return fail(error.message);
  if (!data || data.length === 0) return fail(NOT_EDITABLE);

  return { ok: true, data: null };
}

/** Deletes the portfolio and its placements; boards and items stay. */
export async function deletePortfolioCore(
  supabase: Db,
  input: z.input<typeof deletePortfolioSchema>,
): Promise<ActionResult<null>> {
  const parsed = deletePortfolioSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");

  const { data, error } = await supabase
    .from("portfolios")
    .delete()
    .eq("id", parsed.data.portfolioId)
    .select("id");
  if (error) return fail(error.message);
  if (!data || data.length === 0) return fail(NOT_EDITABLE);

  return { ok: true, data: null };
}

type WorkBoard = WorkTrackingSettings & {
  id: string;
  columns: {
    id: string;
    name: string;
    kind: string;
    position: number;
    settings: unknown;
  }[];
};

/** The done mapping a new placement starts from: the board's own Work tracking
 *  rule, which Today and My Work read too. */
function startingDoneRule(board: WorkBoard): {
  doneColumnId: string | null;
  doneOptionIds: string[];
} {
  const rule = resolveWorkRule(board.columns, board);
  if (!rule.statusColumn) return { doneColumnId: null, doneOptionIds: [] };
  if (rule.doneOptionIds !== null)
    return {
      doneColumnId: rule.statusColumn.id,
      doneOptionIds: [...rule.doneOptionIds],
    };
  const settings = rule.statusColumn.settings as { options?: unknown } | null;
  const options = optionSchema.array().safeParse(settings?.options ?? []);
  return {
    doneColumnId: rule.statusColumn.id,
    doneOptionIds: (options.data ?? [])
      .filter((o) => looksDoneLabel(o.label))
      .map((o) => o.id),
  };
}

export type AddBoardsResult = {
  added: number;
  failed: { boardId: string; error: string }[];
};

/**
 * Add several boards. One that cannot be added is reported by id and does not
 * stop the others. Writes run one after another, because each takes the next
 * position after the last.
 */
export async function addBoardsToPortfolioCore(
  supabase: Db,
  input: z.input<typeof addBoardsSchema>,
): Promise<ActionResult<AddBoardsResult>> {
  const parsed = addBoardsSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const { portfolioId } = parsed.data;
  const boardIds = [...new Set(parsed.data.boardIds)];

  const { data: portfolio, error: portfolioError } = await supabase
    .from("portfolios")
    .select("org_id")
    .eq("id", portfolioId)
    .maybeSingle();
  if (portfolioError) return fail(portfolioError.message);
  if (!portfolio) return fail(NOT_EDITABLE);

  const { data: boards, error: boardsError } = await supabase
    .from("boards")
    .select(
      "id, work_status_column_id, work_done_option_ids, work_due_column_id, columns!columns_board_id_fkey(id, name, kind, position, settings)",
    )
    // A portfolio holds boards of its own organisation only.
    .eq("org_id", portfolio.org_id)
    .in("id", boardIds)
    .eq("columns.kind", "status");
  if (boardsError) return fail(boardsError.message);
  const byId = new Map((boards ?? []).map((b) => [b.id, b as WorkBoard]));

  const result: AddBoardsResult = { added: 0, failed: [] };
  for (const boardId of boardIds) {
    const board = byId.get(boardId);
    const res = board
      ? await placeBoard(supabase, {
          portfolioId,
          boardId,
          ...startingDoneRule(board),
        })
      : fail("You cannot open this board, or it is in another organization.");
    if (res.ok) result.added += 1;
    else result.failed.push({ boardId, error: res.error });
  }
  return { ok: true, data: result };
}

/** Put a removed placement back with every field it had: the Undo of a remove. */
export async function restorePortfolioBoardCore(
  supabase: Db,
  input: z.input<typeof restorePlacementSchema>,
): Promise<ActionResult<null>> {
  const parsed = restorePlacementSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Invalid");
  const d = parsed.data;

  const { data: portfolio, error: portfolioError } = await supabase
    .from("portfolios")
    .select("org_id")
    .eq("id", d.portfolioId)
    .maybeSingle();
  if (portfolioError) return fail(portfolioError.message);
  if (!portfolio) return fail(NOT_EDITABLE);

  const { error } = await supabase.from("portfolio_boards").insert({
    org_id: portfolio.org_id,
    portfolio_id: d.portfolioId,
    board_id: d.boardId,
    position: d.position,
    owner_user_id: d.ownerUserId,
    priority: d.priority,
    budget: d.budget,
    health_override: d.healthOverride,
    status_note: d.statusNote,
    done_column_id: d.doneColumnId,
    done_option_ids: d.doneOptionIds,
  });
  // 23505: someone added the board again in the meantime. Their row stands.
  if (error?.code === "23505")
    return fail("The board was already added again, with its fields empty.");
  if (error?.code === "42501") return fail(NOT_EDITABLE);
  if (error) return fail(error.message);

  return { ok: true, data: null };
}
