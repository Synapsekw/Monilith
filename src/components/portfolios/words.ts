import { daysBetween, formatDay, paceText, plural } from "@/lib/planning/pace";
import { boardProgress, isPastEnd } from "@/lib/portfolios/view";
import type { PortfolioPriority, PortfolioRow } from "@/lib/portfolios/types";

/** What a board the viewer cannot open is called. */
export const HIDDEN_BOARD = "A board you cannot open";

export const boardName = (row: PortfolioRow) =>
  row.readable ? row.name : HIDDEN_BOARD;

export const money = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** 199 of 200 is 99%, not 100%: only a finished board reads as finished. */
export const percent = (p: number | null) =>
  p === null ? "" : `${p < 1 ? Math.min(99, Math.round(p * 100)) : 100}%`;

/** "ends Jan 4" or "ended Dec 1"; empty without a date. */
export function endWords(end: string | null, today: string): string {
  if (end === null) return "";
  return `${end < today ? "ended" : "ends"} ${formatDay(end, today)}`;
}

/** One line on how a board stands against its dates. */
export function boardPace(row: PortfolioRow, today: string): string {
  if (!row.readable) return "Ask its owner for access to see progress";
  if (row.totalItems === 0) return "No items yet";
  if (row.doneColumnId === null) return "Choose what counts as done";
  return paceText({
    progress: boardProgress(row),
    start: row.timelineStart,
    end: row.timelineEnd,
    today,
  });
}

/** Why a board needs someone, in a few words. */
export function boardTrouble(row: PortfolioRow, today: string): string {
  if (isPastEnd(row, today))
    return `ended ${plural(daysBetween(row.timelineEnd!, today), "day")} ago`;
  if (row.overdueItems > 0)
    return `has ${plural(row.overdueItems, "overdue item")}`;
  return row.healthOverride ? "was marked by hand" : "is behind pace";
}

export const PRIORITY_LABEL: Record<PortfolioPriority, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};
