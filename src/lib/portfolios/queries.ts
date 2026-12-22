import { createClient } from "@/lib/supabase/server";
import * as z from "zod";
import { typedRpc } from "@/lib/supabase/typed-rpc";
import { healthSchema, prioritySchema } from "@/lib/validations/portfolios";
import type { PortfolioListEntry } from "@/lib/portfolios/view";
import { listVisibleOrgMembers } from "@/lib/org/visible-roster";
import { labelEmail } from "@/lib/ui/member-label";
import { optionSchema, type ColumnOption } from "@/lib/validations/boards";
import { mergeRows, serverToday } from "@/lib/portfolios/rollup";
import type {
  Placement,
  PortfolioRow,
  RollupRow,
  RowOwner,
} from "@/lib/portfolios/types";
import type { Tables } from "@/types/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/** Hot-path cap (AGENTS.md: bounded reads over indexed columns). Truncates
 * silently at the cap — raise alongside pagination if an org ever approaches it. */
export const PORTFOLIO_LIMIT = 200;

/** Client-injected core.
 *
 * `opts.orgId` is OPTIONAL and genuinely filters. `portfolios` RLS is
 * org-membership, so a multi-org user's read spans every org they belong to; a
 * caller that asked about one org (MCP's `list_portfolios(orgId)`) must not get
 * another org's portfolios folded into the answer. Omitting it preserves the
 * RSC behaviour exactly — `/portfolios` lists across all orgs today. */
export async function listPortfoliosCore(
  supabase: SupabaseClient<Database>,
  opts: { orgId?: string; limit?: number } = {},
): Promise<{ id: string; name: string }[]> {
  const base = supabase.from("portfolios").select("id, name");
  const scoped = opts.orgId ? base.eq("org_id", opts.orgId) : base;
  const { data, error } = await scoped
    .order("created_at", { ascending: true })
    .limit(opts.limit ?? PORTFOLIO_LIMIT);
  // A DB failure is not "no portfolios": throw so the portfolios error
  // boundary renders instead of a silently-empty list.
  if (error) throw new Error(`Failed to load portfolios: ${error.message}`);
  return data ?? [];
}

/** Cookie-bound wrapper — the RSC entry point. Signature unchanged, and it
 * passes no `orgId`: `/portfolios` lists every portfolio the user can see,
 * across orgs, exactly as before. */
export async function listPortfolios(): Promise<
  { id: string; name: string }[]
> {
  const supabase = await createClient();
  return listPortfoliosCore(supabase);
}

/** Owners by user id, over every organisation the portfolios belong to. Each
 *  organisation's roster is cached and narrowed to what the viewer may see. */
async function ownersOf(orgIds: string[]): Promise<Map<string, RowOwner>> {
  const rosters = await Promise.all(
    [...new Set(orgIds)].map((id) => listVisibleOrgMembers(id)),
  );
  return new Map(
    rosters.flat().map((m) => [
      m.userId,
      {
        userId: m.userId,
        fullName: m.fullName,
        email: labelEmail(m),
        avatarUrl: m.avatarUrl,
      },
    ]),
  );
}

/** One portfolio inside the value `portfolios_rollup_packed` returns. */
const packedPortfoliosSchema = z.array(
  z.object({
    portfolio_id: z.string(),
    can_edit: z.boolean(),
    boards: z.array(
      z.object({
        id: z.string(),
        board_id: z.string(),
        position: z.number(),
        owner_user_id: z.string().nullable(),
        priority: prioritySchema.nullable(),
        budget: z.number().nullable(),
        health_override: healthSchema.nullable(),
        status_note: z.string().nullable(),
        done_column_id: z.string().nullable(),
        name: z.string().nullable(),
        total_items: z.number(),
        done_items: z.number(),
        timeline_start: z.string().nullable(),
        timeline_end: z.string().nullable(),
        overdue_items: z.number(),
      }),
    ),
  }),
);

/**
 * Every portfolio the user can see, each with its boards, for the index. Two
 * reads side by side; the second is one value, so the API's 1,000-row limit
 * cannot cut it short.
 */
export async function getPortfolioIndex(
  todayIso: string,
): Promise<PortfolioListEntry[]> {
  const supabase = await createClient();
  const listed = supabase
    .from("portfolios")
    .select("id, org_id, name, description")
    // The same order the packed value takes its first 200 in.
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(PORTFOLIO_LIMIT)
    .then(({ data, error }) => {
      if (error) throw new Error(`Failed to load portfolios: ${error.message}`);
      return data ?? [];
    });
  const [portfolios, packedRes, owners] = await Promise.all([
    listed,
    typedRpc(supabase, "portfolios_rollup_packed", { p_today: todayIso }),
    Promise.resolve(listed).then((ps) => ownersOf(ps.map((p) => p.org_id))),
  ]);
  if (packedRes.error)
    throw new Error(
      `Failed to load portfolio rollups: ${packedRes.error.message}`,
    );
  const packed = new Map(
    packedPortfoliosSchema
      .parse(packedRes.data)
      .map((p) => [p.portfolio_id, p]),
  );

  return portfolios.map((p) => {
    const boards = packed.get(p.id)?.boards ?? [];
    return {
      id: p.id,
      orgId: p.org_id,
      name: p.name,
      description: p.description,
      canEdit: packed.get(p.id)?.can_edit ?? false,
      rows: mergeRows(
        boards.map((b) => ({
          id: b.id,
          boardId: b.board_id,
          position: b.position,
          ownerUserId: b.owner_user_id,
          priority: b.priority,
          budget: b.budget,
          healthOverride: b.health_override,
          statusNote: b.status_note,
          doneColumnId: b.done_column_id,
          // Which statuses count is only needed to edit it, on the page itself.
          doneOptionIds: [],
        })),
        boards.flatMap((b) =>
          b.name === null
            ? []
            : [
                {
                  boardId: b.board_id,
                  name: b.name,
                  totalItems: b.total_items,
                  doneItems: b.done_items,
                  timelineStart: b.timeline_start,
                  timelineEnd: b.timeline_end,
                  overdueItems: b.overdue_items,
                },
              ],
        ),
        owners,
        todayIso,
      ),
    };
  });
}

export type OverdueItem = {
  itemId: string;
  itemName: string;
  boardId: string;
  boardName: string;
  dueOn: string;
};
export type OverdueItemsPage = { rows: OverdueItem[]; total: number };

const overduePageSchema = z.object({
  total: z.number(),
  rows: z.array(
    z.object({
      item_id: z.string(),
      item_name: z.string(),
      board_id: z.string(),
      board_name: z.string(),
      due_on: z.string(),
    }),
  ),
});

/** The items behind a portfolio's overdue number, longest overdue first. */
export async function getOverdueItems(
  supabase: SupabaseClient<Database>,
  portfolioId: string,
  page: { limit: number; offset: number },
): Promise<OverdueItemsPage> {
  const { data, error } = await typedRpc(supabase, "portfolio_overdue_items", {
    p_portfolio_id: portfolioId,
    p_today: serverToday(Date.now()),
    p_limit: page.limit,
    p_offset: page.offset,
  });
  if (error) throw new Error(`Failed to load overdue items: ${error.message}`);
  const parsed = overduePageSchema.parse(data);
  return {
    total: parsed.total,
    rows: parsed.rows.map((r) => ({
      itemId: r.item_id,
      itemName: r.item_name,
      boardId: r.board_id,
      boardName: r.board_name,
      dueOn: r.due_on,
    })),
  };
}

export async function getPortfolio(
  portfolioId: string,
): Promise<Tables<"portfolios"> | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("portfolios")
    .select("*")
    .eq("id", portfolioId)
    .maybeSingle();
  // A DB failure is not a 404: throw so the error boundary renders.
  // Missing/RLS-hidden row stays null → notFound().
  if (error) throw new Error(`Failed to load portfolio: ${error.message}`);
  return data ?? null;
}

function toPlacement(r: Tables<"portfolio_boards">): Placement {
  return {
    id: r.id,
    boardId: r.board_id,
    position: r.position,
    ownerUserId: r.owner_user_id,
    priority: r.priority,
    budget: r.budget === null ? null : Number(r.budget),
    healthOverride: r.health_override,
    statusNote: r.status_note,
    doneColumnId: r.done_column_id,
    doneOptionIds: Array.isArray(r.done_option_ids)
      ? (r.done_option_ids as string[])
      : [],
  };
}

export type PortfolioRowsResult = {
  portfolio: Tables<"portfolios">;
  rows: PortfolioRow[];
};

/** Client-injected core: portfolio + placements + rollup, merged with owners.
 *
 * `ctx.owners` accepts a `Map` OR a `Promise<Map>` so a caller that needs an
 * async lookup (the RSC wrapper resolves org membership from the head row)
 * can pass that lookup as the 4th `Promise.all` slot instead of awaiting it
 * up front — the owner resolution then runs CONCURRENTLY with the
 * portfolio/placements/rollup reads instead of gating them behind a
 * sequential stage. A caller that already has the map (the MCP tool, which
 * must resolve owners before it can decide whether to run the rollup at all)
 * just passes the resolved `Map`; `Promise.all` accepts a plain value in that
 * slot same as a promise. */
export async function getPortfolioRowsCore(
  supabase: SupabaseClient<Database>,
  portfolioId: string,
  ctx: {
    owners: Map<string, RowOwner> | Promise<Map<string, RowOwner>>;
    todayIso: string;
  },
): Promise<PortfolioRowsResult | null> {
  const [portfolioRes, placementsRes, rollupRes, owners] = await Promise.all([
    supabase.from("portfolios").select("*").eq("id", portfolioId).maybeSingle(),
    supabase
      .from("portfolio_boards")
      .select("*")
      .eq("portfolio_id", portfolioId)
      .order("position", { ascending: true }),
    supabase.rpc("portfolio_rollup", {
      p_portfolio_id: portfolioId,
      p_today: ctx.todayIso,
    }),
    ctx.owners,
  ]);

  if (portfolioRes.error)
    throw new Error(`Failed to load portfolio: ${portfolioRes.error.message}`);
  // Before the other two: the rollup raises for a portfolio that is not there,
  // and a deleted one is "not found", not a failure.
  if (!portfolioRes.data) return null;
  if (placementsRes.error)
    throw new Error(
      `Failed to load portfolio placements: ${placementsRes.error.message}`,
    );
  if (rollupRes.error)
    throw new Error(
      `Failed to load portfolio rollup: ${rollupRes.error.message}`,
    );

  const placements = (placementsRes.data ?? []).map(toPlacement);
  const rollups: RollupRow[] = (rollupRes.data ?? []).map((r) => ({
    boardId: r.board_id,
    name: r.name,
    totalItems: Number(r.total_items),
    doneItems: Number(r.done_items),
    timelineStart: r.timeline_start,
    timelineEnd: r.timeline_end,
    overdueItems: Number(r.overdue_items),
  }));

  return {
    portfolio: portfolioRes.data,
    rows: mergeRows(placements, rollups, owners, ctx.todayIso),
  };
}

/** Cookie-bound wrapper — the RSC entry point.
 *
 * The owner map needs the portfolio's org, so this chains `getPortfolio` →
 * the org's roster into a single promise and hands it to the core as the 4th
 * `Promise.all` slot — it resolves CONCURRENTLY with the
 * portfolio/placements/rollup reads (preserving the `c2be916f` waterfall
 * collapse) rather than gating them behind a sequential head read.
 *
 * `canEdit` asks the database's own rule, the one every write is checked with. */
export async function getPortfolioRows(
  portfolioId: string,
): Promise<(PortfolioRowsResult & { canEdit: boolean; today: string }) | null> {
  const supabase = await createClient();
  const todayIso = serverToday(Date.now());
  const owners = getPortfolio(portfolioId).then((head) =>
    ownersOf(head ? [head.org_id] : []),
  );

  const [result, editRes] = await Promise.all([
    getPortfolioRowsCore(supabase, portfolioId, { owners, todayIso }),
    supabase.rpc("can_edit_portfolio", { p_portfolio_id: portfolioId }),
  ]);
  if (!result) return null;
  // Unknown is not "yes": the page then shows no edit controls.
  return { ...result, canEdit: editRes.data === true, today: todayIso };
}

export type StatusColumn = {
  id: string;
  name: string;
  options: ColumnOption[];
};

/** Status-kind columns of a board, for the completion-mapping picker. */
export async function getBoardStatusColumns(
  boardId: string,
): Promise<StatusColumn[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("columns")
    .select("id, name, kind, settings")
    .eq("board_id", boardId)
    .eq("kind", "status")
    .order("position", { ascending: true });
  // A DB failure is not "no status columns": throw so callers (the
  // ActionResult-wrapping server actions) surface it instead of silently
  // offering an empty picker.
  if (error) throw new Error(`Failed to load status columns: ${error.message}`);
  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    options:
      optionSchema
        .array()
        .safeParse((c.settings as { options?: unknown }).options ?? []).data ??
      [],
  }));
}

/** Hot-path cap for the readable-boards read (AGENTS.md: bounded reads).
 * Consumed by `listReadableBoardsCached` in ./queries-cached — the uncached
 * RLS variant was deleted once all callers migrated. Truncates silently at
 * the cap — raise alongside pagination if a user's set ever approaches it. */
export const READABLE_BOARDS_LIMIT = 500;
