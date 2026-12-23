import type { PortfolioRow } from "./types";

/** A board placement with quiet defaults, for tests. */
export function portfolioRow(over: Partial<PortfolioRow> = {}): PortfolioRow {
  const id = over.id ?? "pb1";
  return {
    id,
    boardId: `board-${id}`,
    position: 1,
    ownerUserId: null,
    priority: null,
    budget: null,
    healthOverride: null,
    statusNote: null,
    doneColumnId: "col1",
    doneOptionIds: ["done"],
    name: `Board ${id}`,
    readable: true,
    totalItems: 10,
    doneItems: 5,
    progressPct: 50,
    timelineStart: null,
    timelineEnd: null,
    overdueItems: 0,
    autoHealth: "on_track",
    health: "on_track",
    owner: null,
    ...over,
  };
}
