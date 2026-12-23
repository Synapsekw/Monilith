import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createClient } from "@/lib/supabase/server";
import { typedRpc } from "@/lib/supabase/typed-rpc";
import { getUser } from "@/lib/auth/session";
import { resolveActiveOrg } from "@/lib/org/active";
import { getUserTimeZoneCached } from "@/lib/profile/queries-cached";
import { todayInTimeZone } from "@/lib/focus/today";
import { effectiveTimeZone } from "@/lib/datetime/timezone";
import {
  FOCUS_MAX_LIMIT,
  getFocusTodayCore,
  type FocusResult,
} from "@/lib/focus/queries";
import { requireAiEntitlement } from "@/lib/ai/entitlement";
import { fail, type ActionResult } from "@/lib/actions/result";
import { endOfWeek, type MyWorkItem } from "@/lib/my-work/bucket";
import {
  parseWorkPage,
  WORK_PAGE,
  type WorkPage,
  type WorkView,
} from "@/lib/my-work/view";

/**
 * Cap of the assistant's flat list. It cuts AFTER ordering owned items first,
 * then by due date. The My Work page pages instead: see getMyWorkPageCore.
 */
export const MY_WORK_ITEM_LIMIT = 500;

/**
 * The flat list behind the `get_my_work` tool. The RPC is SECURITY INVOKER, so RLS scopes
 * rows to the caller; `auth.uid()` supplies the user.
 *
 * Open items assigned to the caller in ONE organization, owned before
 * supported, earliest due first (ordered before the limit in SQL), read from the shared `item_facts` view so
 * "open" and "due" mean the same thing here as in every other surface.
 *
 * Returns a discriminated result rather than swallowing RPC errors into `[]`:
 * the MCP path needs to tell a genuine failure apart from "no assigned items"
 * (surfaced as `isError: true` in `getMyWorkHandler`).
 */
export async function getMyWorkItemsCore(
  supabase: SupabaseClient<Database>,
  args: { orgId: string; limit?: number },
): Promise<{ ok: true; items: MyWorkItem[] } | { ok: false; error: string }> {
  const { data, error } = await typedRpc(supabase, "get_my_open_work_v2", {
    p_org_id: args.orgId,
    p_limit: args.limit ?? MY_WORK_ITEM_LIMIT,
  });
  if (error) return { ok: false, error: error.message };
  const items = (data ?? []).map((r) => ({
    itemId: r.item_id,
    itemName: r.item_name,
    boardId: r.board_id,
    boardName: r.board_name ?? "Unknown board",
    groupName: r.group_name,
    status:
      r.status_label !== null
        ? { label: r.status_label, color: r.status_color ?? "" }
        : null,
    dueDate: r.due_date,
    role:
      r.role === "supporting" ? ("supporting" as const) : ("owner" as const),
  }));
  return { ok: true, items };
}

/**
 * One page of the "All my work" list: searched, filtered, grouped and counted
 * in SQL before the page is cut (`get_my_work_page`, SECURITY INVOKER). An
 * unreadable answer is an error, never an empty list: "no work" must be true.
 */
export async function getMyWorkPageCore(
  supabase: SupabaseClient<Database>,
  args: { orgId: string; today: string; view: WorkView; offset: number },
): Promise<ActionResult<WorkPage>> {
  const { view } = args;
  const { data, error } = await typedRpc(supabase, "get_my_work_page", {
    p_org_id: args.orgId,
    p_today: args.today,
    p_week_end: endOfWeek(args.today),
    p_search: view.q || null,
    p_due: view.due,
    p_board: view.board,
    p_status: view.status,
    p_group: view.group,
    p_limit: WORK_PAGE,
    p_offset: args.offset,
  });
  if (error) return fail(error.message);
  const page = parseWorkPage(data, args.today);
  return page
    ? { ok: true, data: page }
    : fail("The list came back in a form this version cannot read.");
}

/**
 * Whether the member's org may use the assistant. The entitlement check only
 * has a throwing form (it is the route's gate), so a throw reads as "no" — the
 * button simply is not offered, and the page never fails over it.
 */
async function aiAvailable(orgId: string): Promise<boolean> {
  try {
    await requireAiEntitlement(orgId, "ask_pulse");
    return true;
  } catch {
    return false;
  }
}

/** Who is asking, for which organization, and what day it is for them. */
export async function getMyWorkScope() {
  const user = await getUser();
  const org = user ? await resolveActiveOrg() : null;
  const tz = user ? await getUserTimeZoneCached(user.id) : null;
  const orgTimeZone = org?.timezone ?? null;
  const { today } = todayInTimeZone(
    effectiveTimeZone(tz, orgTimeZone),
    Date.now(),
  );
  return { user, org, orgTimeZone, today };
}

/**
 * Page-level read: the ranked Today list, the first page of the full list for
 * the view in the URL, and whether to offer "Ask about my day". Days are the
 * member's own (profile zone, then org zone, then UTC).
 *
 * One round of parallel reads on first paint. A failed read is `null` for that
 * block alone, which says so; it never takes the other one down.
 */
export async function getMyWorkPageData(view: WorkView): Promise<{
  orgId: string | null;
  list: WorkPage | null;
  focus: FocusResult | null;
  canAsk: boolean;
}> {
  const { user, org, orgTimeZone, today } = await getMyWorkScope();
  if (!user || !org)
    return { orgId: null, list: null, focus: null, canAsk: false };

  const supabase = await createClient();
  const [list, focus, canAsk] = await Promise.all([
    getMyWorkPageCore(supabase, { orgId: org.id, today, view, offset: 0 }),
    getFocusTodayCore(supabase, {
      orgId: org.id,
      userId: user.id,
      orgTimeZone,
      // The most the function returns. The block shows 7 and reveals the
      // rest from memory, so "Show more" never costs a round trip.
      limit: FOCUS_MAX_LIMIT,
    }),
    aiAvailable(org.id),
  ]);
  if (!list.ok) console.error("[my-work] list read failed:", list.error);
  return {
    orgId: org.id,
    list: list.ok ? list.data : null,
    focus: focus.ok ? focus.data : null,
    canAsk,
  };
}
