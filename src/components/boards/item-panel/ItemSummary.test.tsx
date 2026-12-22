import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { BoardCache } from "@/lib/boards/cache";
import { boardKey } from "@/lib/boards/use-board-cache";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ItemGroupLabel, ItemSummary } from "./ItemSummary";

const col = (id: string, name: string, kind: string, settings = {}) => ({
  id,
  board_id: "b1",
  name,
  kind,
  settings,
  position: "sodpnl".indexOf(id),
});

function makeCache(over: Partial<Record<string, unknown>> = {}): BoardCache {
  return {
    board: { id: "b1", name: "Launch" },
    groups: [{ id: "g1", name: "In review", color: "#00c875", position: 1 }],
    columns: [
      col("s", "Stage", "status", {
        options: [
          { id: "doing", label: "Working on it", color: "#fdab3d" },
          { id: "done", label: "Done", color: "#00c875" },
        ],
      }),
      col("o", "Owner", "people"),
      col("d", "Due date", "date"),
      col("p", "Priority", "status", {
        options: [{ id: "hi", label: "High", color: "#e2445c" }],
      }),
      col("n", "Notes", "text"),
    ],
    items: [{ id: "i1", board_id: "b1", group_id: "g1", name: "Ship it" }],
    cellValues: [
      { item_id: "i1", column_id: "s", value: { optionId: "doing" } },
      { item_id: "i1", column_id: "d", value: { date: "2020-03-04" } },
      { item_id: "i1", column_id: "p", value: { optionId: "hi" } },
      { item_id: "i1", column_id: "n", value: { text: "Secret note" } },
    ],
    dependencies: [],
    ...over,
  } as unknown as BoardCache;
}

function show(cache: BoardCache | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cache) qc.setQueryData(boardKey("b1"), cache);
  return render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <ItemGroupLabel itemId="i1" boardId="b1" />
        <ItemSummary itemId="i1" boardId="b1" members={[]} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

const valueOf = (label: string) =>
  screen.getByText(label, { selector: "dt" }).nextElementSibling;

describe("ItemSummary", () => {
  it("shows status, owner, due date and priority under the board's own names", () => {
    show(makeCache());
    expect(valueOf("Stage")).toHaveTextContent("Working on it");
    expect(valueOf("Owner")).toHaveTextContent("Not set");
    expect(valueOf("Due date")).toHaveTextContent(/Mar/);
    expect(valueOf("Priority")).toHaveTextContent("High");
    expect(screen.queryByText("Secret note")).not.toBeInTheDocument();
  });

  it("says when an unfinished item is overdue, and not once it is done", () => {
    const { unmount } = show(makeCache());
    expect(valueOf("Due date")).toHaveTextContent(/overdue/i);
    unmount();
    const done = makeCache();
    done.cellValues[0]!.value = { optionId: "done" };
    show(done);
    expect(valueOf("Due date")).not.toHaveTextContent(/overdue/i);
  });

  it("follows the owner column chosen in Work tracking", () => {
    const cache = makeCache();
    cache.columns.push(col("l", "Buddy", "people") as never);
    cache.board = { ...cache.board, work_owner_column_id: "l" } as never;
    show(cache);
    expect(screen.getByText("Buddy", { selector: "dt" })).toBeInTheDocument();
    expect(screen.queryByText("Owner")).not.toBeInTheDocument();
  });

  it("reads an unset priority as not set, and a derived critical one as critical", () => {
    const columns = [col("p", "Priority", "priority")];
    const quiet = show(makeCache({ columns, cellValues: [] }));
    expect(valueOf("Priority")).toHaveTextContent("Not set");
    quiet.unmount();
    const dependencies = Array.from({ length: 12 }, (_, i) => ({
      id: `dep${i}`,
      predecessor_id: "i1",
    }));
    show(makeCache({ columns, cellValues: [], dependencies }));
    expect(valueOf("Priority")).toHaveTextContent("Critical");
  });

  it("names the item's group", () => {
    show(makeCache());
    expect(screen.getByText("In review")).toBeInTheDocument();
  });

  it("shows nothing when the board has none of these columns, or is not loaded", () => {
    const a = show(makeCache({ columns: [col("n", "Notes", "text")] }));
    expect(document.querySelector("dl")).toBeNull();
    a.unmount();
    show(null);
    expect(document.querySelector("dl")).toBeNull();
  });
});
