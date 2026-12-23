"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";

import { createClient } from "@/lib/supabase/server";
import { getActiveOrgId } from "@/lib/org/active";
import {
  getBoardStatusColumns,
  getOverdueItems,
  type OverdueItemsPage,
  type StatusColumn,
} from "@/lib/portfolios/queries";
import {
  addBoardsToPortfolioCore,
  createPortfolioCore,
  deletePortfolioCore,
  removePortfolioBoardCore,
  restorePortfolioBoardCore,
  updatePortfolioCore,
  updatePortfolioPlacementCore,
  type AddBoardsResult,
} from "@/lib/portfolios/core";
import {
  boardIdsSchema,
  overdueItemsSchema,
  updatePortfolioSchema,
} from "@/lib/validations/portfolios";
import type { Tables } from "@/types/database.types";
import { fail, type ActionResult } from "@/lib/actions/result";

/**
 * Cookie-bound wrappers. Each supplies the request's RLS client to its core in
 * `./core`, then revalidates — the one step a core must not take.
 * `manage_portfolio` over MCP calls the same cores with a bridged client.
 */

/** A change on a portfolio's page also changes its card on the index. */
function revalidatePortfolio(portfolioId: string) {
  revalidatePath("/portfolios");
  revalidatePath(`/portfolios/${portfolioId}`);
}

/**
 * Create a portfolio, then add its description and first boards. Everything is
 * checked before the first write; if a later write fails the portfolio stays,
 * and `notAdded` names the boards that did not make it.
 */
export async function createPortfolio(input: {
  name: string;
  description?: string | null;
  boardIds?: string[];
}): Promise<
  ActionResult<{
    portfolio: Tables<"portfolios">;
    notAdded: AddBoardsResult["failed"];
    /** The portfolio exists, but its description could not be saved. */
    descriptionLost: boolean;
  }>
> {
  const description = updatePortfolioSchema.shape.description.safeParse(
    input.description ?? null,
  );
  if (!description.success)
    return fail(description.error.issues[0]?.message ?? "Invalid");
  const boardIds = boardIdsSchema.safeParse(input.boardIds ?? []);
  if (!boardIds.success)
    return fail(boardIds.error.issues[0]?.message ?? "Invalid");

  const [supabase, orgId] = await Promise.all([
    createClient(),
    getActiveOrgId(),
  ]);
  if (!orgId) return fail("No organization.");
  const res = await createPortfolioCore(supabase, orgId, { name: input.name });
  if (!res.ok) return res;
  const { portfolio } = res.data;

  const described = description.data
    ? await updatePortfolioCore(supabase, {
        portfolioId: portfolio.id,
        name: portfolio.name,
        description: description.data,
      })
    : null;
  let notAdded: AddBoardsResult["failed"] = [];
  if (boardIds.data.length > 0) {
    const added = await addBoardsToPortfolioCore(supabase, {
      portfolioId: portfolio.id,
      boardIds: boardIds.data,
    });
    notAdded = added.ok
      ? added.data.failed
      : boardIds.data.map((boardId) => ({ boardId, error: added.error }));
  }

  revalidatePath("/portfolios");
  return {
    ok: true,
    data: { portfolio, notAdded, descriptionLost: described?.ok === false },
  };
}

export async function updatePortfolio(input: {
  portfolioId: string;
  name: string;
  description: string | null;
}): Promise<ActionResult<null>> {
  const supabase = await createClient();
  const res = await updatePortfolioCore(supabase, input);
  if (res.ok) revalidatePortfolio(input.portfolioId);
  return res;
}

export async function deletePortfolio(input: {
  portfolioId: string;
}): Promise<ActionResult<null>> {
  const supabase = await createClient();
  const res = await deletePortfolioCore(supabase, input);
  // Only the index: re-rendering the deleted portfolio's own page would answer
  // "not found" before the browser has left it.
  if (res.ok) revalidatePath("/portfolios");
  return res;
}

export async function addBoardsToPortfolio(input: {
  portfolioId: string;
  boardIds: string[];
}): Promise<ActionResult<AddBoardsResult>> {
  const supabase = await createClient();
  const res = await addBoardsToPortfolioCore(supabase, input);
  if (res.ok && res.data.added > 0) revalidatePortfolio(input.portfolioId);
  return res;
}

export async function restorePortfolioBoard(
  input: Parameters<typeof restorePortfolioBoardCore>[1],
): Promise<ActionResult<null>> {
  const supabase = await createClient();
  const res = await restorePortfolioBoardCore(supabase, input);
  if (res.ok) revalidatePortfolio(input.portfolioId);
  return res;
}

/** One page of the items behind the overdue number. */
export async function getPortfolioOverdueItems(input: {
  portfolioId: string;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<OverdueItemsPage>> {
  const parsed = overdueItemsSchema.safeParse(input);
  if (!parsed.success) return fail("Invalid request.");
  const { portfolioId, ...page } = parsed.data;
  try {
    const supabase = await createClient();
    return {
      ok: true,
      data: await getOverdueItems(supabase, portfolioId, page),
    };
  } catch (err) {
    console.error("[getPortfolioOverdueItems]", err);
    return fail("Try again in a moment.");
  }
}

export async function removePortfolioBoard(input: {
  placementId: string;
  portfolioId: string;
}): Promise<ActionResult<{ placement: Tables<"portfolio_boards"> }>> {
  const supabase = await createClient();
  const res = await removePortfolioBoardCore(supabase, input);
  if (res.ok) revalidatePortfolio(input.portfolioId);
  return res;
}

export async function updatePortfolioPlacement(input: {
  placementId: string;
  portfolioId: string;
  ownerUserId?: string | null;
  priority?: "low" | "medium" | "high" | "critical" | null;
  budget?: number | null;
  healthOverride?: "on_track" | "at_risk" | "off_track" | null;
  statusNote?: string | null;
  doneColumnId?: string | null;
  doneOptionIds?: string[];
}): Promise<ActionResult<null>> {
  const supabase = await createClient();
  const res = await updatePortfolioPlacementCore(supabase, input);
  if (res.ok) revalidatePortfolio(input.portfolioId);
  return res;
}

export async function getStatusColumnsForBoard(
  boardId: string,
): Promise<ActionResult<{ columns: StatusColumn[] }>> {
  const parsed = z.string().uuid().safeParse(boardId);
  if (!parsed.success) return fail("Invalid board");

  // `getBoardStatusColumns` throws on a DB/RLS failure (deliberately — an empty
  // picker would misrepresent it). Convert it here so the declared
  // `ActionResult` contract holds and callers get their own error state.
  try {
    const columns = await getBoardStatusColumns(parsed.data);
    return { ok: true, data: { columns } };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}
