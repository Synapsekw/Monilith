import type { PlanHealth } from "@/components/planning/health";
import type { PortfolioRow } from "./types";

/**
 * What the Portfolios screens derive from rows that are already loaded: display
 * health, totals, order and search. Pure, so tabs, sorting and searching cost no
 * request. The counting rule itself lives in the database and in `rollup.ts`.
 */

export type PortfolioListEntry = {
  id: string;
  orgId: string;
  name: string;
  description: string | null;
  canEdit: boolean;
  rows: PortfolioRow[];
};

/** Done share of a board (0..1), or null when nothing says what done means. */
export function boardProgress(row: PortfolioRow): number | null {
  if (row.doneColumnId === null || row.totalItems === 0) return null;
  return row.doneItems / row.totalItems;
}

/** What pace and overdue items say, with a finished board reading "done". */
export function automaticHealth(row: PortfolioRow): PlanHealth | null {
  return boardProgress(row) === 1 ? "done" : row.autoHealth;
}

export function boardHealth(row: PortfolioRow): PlanHealth | null {
  return row.healthOverride ?? automaticHealth(row);
}

/** Set by hand to something pace does not say. */
export function healthDiffers(row: PortfolioRow): boolean {
  const auto = automaticHealth(row);
  return (
    row.healthOverride !== null && auto !== null && row.healthOverride !== auto
  );
}

export function isPastEnd(row: PortfolioRow, today: string): boolean {
  return (
    row.timelineEnd !== null &&
    row.timelineEnd < today &&
    boardProgress(row) !== 1
  );
}

const RANK: Record<PlanHealth, number> = {
  off_track: 0,
  at_risk: 1,
  on_track: 2,
  done: 3,
};
const rankOf = (h: PlanHealth | null) => (h === null ? 4 : RANK[h]);

export type PortfolioTotals = {
  boards: number;
  /** Over the boards that say what done means; null when none does. */
  progress: number | null;
  doneItems: number;
  totalItems: number;
  /** Every item, also on boards that do not say what done means. */
  allItems: number;
  /** Readable boards with items whose done rule is missing: not in `progress`. */
  unmapped: number;
  overdue: number;
  mix: Record<PlanHealth, number>;
  start: string | null;
  end: string | null;
  budget: number;
  budgeted: number;
};

export function summarize(rows: PortfolioRow[]): PortfolioTotals {
  const t: PortfolioTotals = {
    boards: rows.length,
    progress: null,
    doneItems: 0,
    totalItems: 0,
    allItems: 0,
    unmapped: 0,
    overdue: 0,
    mix: { done: 0, on_track: 0, at_risk: 0, off_track: 0 },
    start: null,
    end: null,
    budget: 0,
    budgeted: 0,
  };
  for (const row of rows) {
    t.allItems += row.totalItems;
    if (row.doneColumnId !== null) {
      t.doneItems += row.doneItems;
      t.totalItems += row.totalItems;
    } else if (row.totalItems > 0) t.unmapped += 1;
    t.overdue += row.overdueItems;
    const health = boardHealth(row);
    if (health) t.mix[health] += 1;
    const { timelineStart: s, timelineEnd: e } = row;
    if (s !== null && (t.start === null || s < t.start)) t.start = s;
    if (e !== null && (t.end === null || e > t.end)) t.end = e;
    if (row.budget !== null) {
      t.budget += row.budget;
      t.budgeted += 1;
    }
  }
  if (t.totalItems > 0) t.progress = t.doneItems / t.totalItems;
  return t;
}

export type IndexTotals = {
  boards: number;
  mix: Record<PlanHealth, number>;
  overdue: number;
  overdueBoards: number;
  /** Names of boards past their end date, longest past first. */
  pastEnd: string[];
  budget: number;
  budgeted: number;
  placements: number;
};

/**
 * Totals over every portfolio. A board placed in two portfolios is one board:
 * it counts once, with its worse health and its larger overdue number. Budgets
 * belong to a placement, so they add up.
 */
export function totalsAcross(
  portfolios: PortfolioListEntry[],
  today: string,
): IndexTotals {
  const byBoard = new Map<
    string,
    { health: PlanHealth | null; overdue: number; late: PortfolioRow | null }
  >();
  let budget = 0;
  let budgeted = 0;
  let placements = 0;
  for (const row of portfolios.flatMap((p) => p.rows)) {
    placements += 1;
    if (row.budget !== null) {
      budget += row.budget;
      budgeted += 1;
    }
    const seen = byBoard.get(row.boardId);
    const health = boardHealth(row);
    byBoard.set(row.boardId, {
      health:
        seen && rankOf(seen.health) <= rankOf(health) ? seen.health : health,
      overdue: Math.max(seen?.overdue ?? 0, row.overdueItems),
      late: seen?.late ?? (isPastEnd(row, today) ? row : null),
    });
  }
  const boards = [...byBoard.values()];
  const mix = { done: 0, on_track: 0, at_risk: 0, off_track: 0 };
  for (const b of boards) if (b.health) mix[b.health] += 1;
  return {
    boards: boards.length,
    mix,
    overdue: boards.reduce((n, b) => n + b.overdue, 0),
    overdueBoards: boards.filter((b) => b.overdue > 0).length,
    pastEnd: boards
      .flatMap((b) => (b.late ? [b.late] : []))
      .sort((a, b) => a.timelineEnd!.localeCompare(b.timelineEnd!))
      .map((r) => r.name),
    budget,
    budgeted,
    placements,
  };
}

export const BOARD_SORTS = [
  "health",
  "name",
  "progress",
  "end",
  "overdue",
  "priority",
  "budget",
] as const;
export type BoardSort = (typeof BOARD_SORTS)[number];

const PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
/** Dates sort as text; a missing one goes last. */
const NO_DATE = "9999-12-31";

export function sortBoards(
  rows: PortfolioRow[],
  sort: BoardSort,
): PortfolioRow[] {
  const compare: Record<
    BoardSort,
    (a: PortfolioRow, b: PortfolioRow) => number
  > = {
    health: (a, b) =>
      rankOf(boardHealth(a)) - rankOf(boardHealth(b)) ||
      b.overdueItems - a.overdueItems,
    name: () => 0,
    progress: (a, b) => (boardProgress(b) ?? -1) - (boardProgress(a) ?? -1),
    end: (a, b) =>
      (a.timelineEnd ?? NO_DATE).localeCompare(b.timelineEnd ?? NO_DATE),
    overdue: (a, b) => b.overdueItems - a.overdueItems,
    priority: (a, b) =>
      (a.priority ? PRIORITY_RANK[a.priority] : 4) -
      (b.priority ? PRIORITY_RANK[b.priority] : 4),
    budget: (a, b) => (b.budget ?? -1) - (a.budget ?? -1),
  };
  return rows
    .slice()
    .sort((a, b) => compare[sort](a, b) || a.name.localeCompare(b.name));
}

export const PORTFOLIO_SORTS = ["attention", "end", "name"] as const;
export type PortfolioSort = (typeof PORTFOLIO_SORTS)[number];

export function sortPortfolios(
  portfolios: PortfolioListEntry[],
  sort: PortfolioSort,
): PortfolioListEntry[] {
  const totals = new Map(portfolios.map((p) => [p.id, summarize(p.rows)]));
  const of = (p: PortfolioListEntry) => totals.get(p.id)!;
  return portfolios.slice().sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    const order =
      sort === "end"
        ? (x.end ?? NO_DATE).localeCompare(y.end ?? NO_DATE)
        : sort === "attention"
          ? y.mix.off_track - x.mix.off_track ||
            y.mix.at_risk - x.mix.at_risk ||
            y.overdue - x.overdue
          : 0;
    return order || a.name.localeCompare(b.name);
  });
}

/** Matches a portfolio's name or the name of any of its boards. */
export function searchPortfolios(
  portfolios: PortfolioListEntry[],
  q: string,
): PortfolioListEntry[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return portfolios;
  return portfolios.filter((p) =>
    [p.name, ...p.rows.filter((r) => r.readable).map((r) => r.name)].some((n) =>
      n.toLowerCase().includes(needle),
    ),
  );
}

/** The board to name on a card, or null when nothing needs attention. */
export function worstBoard(rows: PortfolioRow[]): PortfolioRow | null {
  const first = sortBoards(rows, "health")[0];
  const health = first ? boardHealth(first) : null;
  return health === "off_track" || health === "at_risk" ? first! : null;
}
