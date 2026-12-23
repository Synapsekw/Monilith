import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { ToolDescriptor } from "@/lib/mcp/tools/descriptor";
import { scopeFor } from "@/lib/mcp/tools/descriptor";
import {
  ACCESS_CHECK_FAILED_ERROR,
  boardEditRefusal,
} from "@/lib/boards/edit-access";
import { getBoardAccessCore } from "@/lib/boards/queries";
import { getReportCore } from "@/lib/reports/queries";
import { resolveReportAccessCore } from "@/lib/reports/access";
import { typedRpc } from "@/lib/supabase/typed-rpc";
import { resolveTargetBoardId } from "./target-board";

export {
  ACCESS_CHECK_FAILED_ERROR,
  VIEW_ONLY_ERROR,
} from "@/lib/boards/edit-access";
export const BOARD_NOT_FOUND_ERROR =
  "Couldn't find what this change is for. It may have been deleted, or it isn't shared with this account.";
export const OWNER_ONLY_ERROR =
  "Only the board's owner can archive or restore it.";
export const NO_EDIT_ERROR =
  "This account doesn't have edit access to that, so it can't be changed.";
export const GUEST_ERROR =
  "Guests can't create or change this in the organization.";

/**
 * Writes that address no single board. Each has its own rule in
 * `orgLevelRefusal`; a test fails when a new catalog write is in neither set.
 */
export const ORG_LEVEL_WRITES: ReadonlySet<string> = new Set([
  "manage_board",
  "manage_goal",
  "manage_portfolio",
  "manage_report",
  "manage_dashboard",
  "manage_widget",
]);

type Client = SupabaseClient<Database>;
/** Answers already given in this turn or apply, so a batch of changes to one
 *  board asks once. Failed checks are never kept. */
export type AccessCache = Map<string, string | null>;

async function guestRefusal(
  client: Client,
  orgId: string,
): Promise<string | null> {
  const { data, error } = await typedRpc(client, "is_org_guest", {
    p_org_id: orgId,
  });
  if (error) return ACCESS_CHECK_FAILED_ERROR;
  return data === true ? GUEST_ERROR : null;
}

async function orgLevelRefusal(args: {
  client: Client;
  actorId: string;
  orgId: string;
  tool: string;
  input: Record<string, unknown>;
}): Promise<string | null> {
  const { client, actorId, orgId, tool, input } = args;
  if (!ORG_LEVEL_WRITES.has(tool)) return null;

  if (tool === "manage_goal" && typeof input.goalId === "string") {
    const { data, error } = await typedRpc(client, "can_edit_goal", {
      p_goal_id: input.goalId,
    });
    if (error) return ACCESS_CHECK_FAILED_ERROR;
    return data === true ? null : NO_EDIT_ERROR;
  }
  if (tool === "manage_portfolio" && typeof input.portfolioId === "string") {
    const { data, error } = await typedRpc(client, "can_edit_portfolio", {
      p_portfolio_id: input.portfolioId,
    });
    if (error) return ACCESS_CHECK_FAILED_ERROR;
    return data === true ? null : NO_EDIT_ERROR;
  }
  if (tool === "manage_report" && typeof input.reportId === "string") {
    const report = await getReportCore(client, input.reportId);
    if (!report) return NO_EDIT_ERROR;
    const access = await resolveReportAccessCore(client, report, actorId);
    return access.canEdit ? null : NO_EDIT_ERROR;
  }
  // Creates, and dashboards and widgets, which every member may edit.
  return guestRefusal(client, orgId);
}

/**
 * May the acting account make this change? Asked twice: when the assistant
 * proposes it, so nobody is offered a change they cannot make, and again when
 * it is applied, because access can be taken away in between. RLS still
 * judges the write itself; this is what turns its silence into an answer.
 *
 * `client` and `actorId` are the ACTING account's: the person, or on a Mono
 * thread the Mono. Call it for writes only. Never throws.
 */
export async function checkWriteAccess(args: {
  client: Client;
  actorId: string;
  orgId: string;
  descriptor: ToolDescriptor;
  input: Record<string, unknown>;
  cache: AccessCache;
}): Promise<{ refusal: string | null; boardId: string | null }> {
  const { client, actorId, orgId, descriptor, input, cache } = args;
  const tool = descriptor.name;

  const once = async (
    key: string,
    ask: () => Promise<string | null>,
  ): Promise<string | null> => {
    const known = cache.get(key);
    if (known !== undefined) return known;
    const answer = await ask();
    if (answer !== ACCESS_CHECK_FAILED_ERROR) cache.set(key, answer);
    return answer;
  };

  try {
    if (scopeFor(descriptor, input) === "none")
      return {
        refusal: await orgLevelRefusal({ client, actorId, orgId, tool, input }),
        boardId: null,
      };

    // Time logged against a category names no item, so no board.
    if (tool === "log_time_allocation" && typeof input.itemId !== "string")
      return {
        refusal: await once(`guest:${orgId}`, () =>
          guestRefusal(client, orgId),
        ),
        boardId: null,
      };

    const boardId =
      (await resolveTargetBoardId(client, descriptor, input)) ?? null;
    if (!boardId) return { refusal: BOARD_NOT_FOUND_ERROR, boardId: null };

    // A person's own time is theirs to log on any board they can read, and
    // that the item resolved at all means they can.
    if (tool === "log_time_allocation") return { refusal: null, boardId };

    if (tool === "manage_board") {
      if (input.action === "duplicate")
        return {
          refusal: await once(`guest:${orgId}`, () =>
            guestRefusal(client, orgId),
          ),
          boardId,
        };
      if (input.action === "archive" || input.action === "restore") {
        const access = await getBoardAccessCore(client, actorId, boardId);
        return {
          refusal: access === "owner" ? null : OWNER_ONLY_ERROR,
          boardId,
        };
      }
    }

    return {
      refusal: await once(`board:${boardId}`, () =>
        boardEditRefusal(client, boardId),
      ),
      boardId,
    };
  } catch (e) {
    console.error("[assistant] access check failed", tool, e);
    return { refusal: ACCESS_CHECK_FAILED_ERROR, boardId: null };
  }
}
