import { describe, expect, it } from "vitest";
import type { CacheCellValue } from "@/lib/boards/cache";
import type { BoardCellValue } from "@/lib/boards/queries";
import {
  addDependency,
  buildCellMap,
  cellKey,
  insertColumn,
  insertGroup,
  insertItem,
  removeCellValue,
  removeColumn,
  removeDependency,
  removeGroup,
  removeItem,
  replaceColumn,
  clearColumnWidths,
  replaceGroup,
  replaceItem,
  replaceItemId,
  replaceBoard,
  upsertCellValue,
  prependColumnFile,
  removeColumnFile,
  filesForCell,
  prependTimeEntry,
  removeTimeEntry,
  upsertTimeEntry,
  timeEntriesForCell,
  moveItemToGroup,
  type BoardCache,
  type CacheAttachment,
  type CacheColumn,
  type CacheDependency,
  type CacheTimeEntry,
} from "./cache";

function baseCache(): BoardCache {
  return {
    board: { id: "b1", org_id: "o1", name: "B" } as BoardCache["board"],
    groups: [],
    columns: [],
    items: [
      { id: "i1", board_id: "b1", group_id: "g1", name: "One" } as never,
      { id: "i2", board_id: "b1", group_id: "g1", name: "Two" } as never,
    ],
    cellValues: [
      {
        item_id: "i1",
        column_id: "c1",
        org_id: "o1",
        board_id: "b1",
        value: { text: "old" },
      } as never,
    ],
    dependencies: [],
    attachments: [],
    timeEntries: [],
    relationLinks: [],
    mirrorTargetCells: [],
    mirrorTargetColumns: [],
  };
}

describe("upsertCellValue", () => {
  it("replaces an existing cell value by (item_id, column_id)", () => {
    const next = upsertCellValue(baseCache(), {
      item_id: "i1",
      column_id: "c1",
      org_id: "o1",
      board_id: "b1",
      value: { text: "new" },
    } as never);
    const cell = next.cellValues.find(
      (c) => c.item_id === "i1" && c.column_id === "c1",
    );
    expect((cell!.value as { text: string }).text).toBe("new");
    expect(next.cellValues).toHaveLength(1);
  });

  it("inserts a new cell value when none exists", () => {
    const next = upsertCellValue(baseCache(), {
      item_id: "i2",
      column_id: "c1",
      org_id: "o1",
      board_id: "b1",
      value: { text: "x" },
    } as never);
    expect(next.cellValues).toHaveLength(2);
  });

  it("does not mutate the input cache (immutable)", () => {
    const input = baseCache();
    upsertCellValue(input, {
      item_id: "i1",
      column_id: "c1",
      org_id: "o1",
      board_id: "b1",
      value: { text: "new" },
    } as never);
    expect((input.cellValues[0].value as { text: string }).text).toBe("old");
  });
});

describe("removeCellValue", () => {
  it("removes the cell value for (item_id, column_id)", () => {
    const next = removeCellValue(baseCache(), "i1", "c1");
    expect(next.cellValues).toHaveLength(0);
  });

  it("is a no-op when the cell does not exist", () => {
    const next = removeCellValue(baseCache(), "i2", "c9");
    expect(next.cellValues).toHaveLength(1);
  });
});

describe("replaceItem", () => {
  it("replaces a matching item by id", () => {
    const next = replaceItem(baseCache(), {
      id: "i1",
      board_id: "b1",
      group_id: "g1",
      name: "Renamed",
    } as never);
    expect(next.items.find((i) => i.id === "i1")!.name).toBe("Renamed");
  });
});

describe("replaceBoard", () => {
  it("replaces the board row", () => {
    const next = replaceBoard(baseCache(), {
      id: "b1",
      org_id: "o1",
      name: "Renamed board",
    } as never);
    expect(next.board.name).toBe("Renamed board");
  });
});

describe("replaceGroup", () => {
  it("replaces a matching group by id", () => {
    const withGroup = {
      ...baseCache(),
      groups: [
        {
          id: "g1",
          board_id: "b1",
          name: "Group 1",
          color: "#0073ea",
        } as never,
      ],
    };
    const next = replaceGroup(withGroup, {
      id: "g1",
      board_id: "b1",
      name: "Renamed group",
      color: "#0073ea",
    } as never);
    expect(next.groups.find((g) => g.id === "g1")!.name).toBe("Renamed group");
  });
});

describe("insertItem", () => {
  it("appends a new item", () => {
    const next = insertItem(baseCache(), {
      id: "i3",
      board_id: "b1",
      group_id: "g1",
      name: "Three",
    } as never);
    expect(next.items).toHaveLength(3);
  });

  it("is idempotent — does not duplicate an existing item id", () => {
    const next = insertItem(baseCache(), {
      id: "i1",
      board_id: "b1",
      group_id: "g1",
      name: "One",
    } as never);
    expect(next.items).toHaveLength(2);
  });
});

describe("replaceItemId", () => {
  function withTemp(): BoardCache {
    const c = baseCache();
    return {
      ...c,
      items: [
        c.items[0],
        {
          id: "optimistic-x",
          board_id: "b1",
          group_id: "g1",
          name: "Temp",
        } as never,
        c.items[1],
      ],
      cellValues: [
        ...c.cellValues,
        {
          item_id: "optimistic-x",
          column_id: "c1",
          org_id: "o1",
          board_id: "b1",
          value: { text: "typed" },
        } as never,
      ],
    };
  }

  const server = {
    id: "srv1",
    board_id: "b1",
    group_id: "g1",
    name: "Temp",
    position: 3,
  } as never as BoardCache["items"][number];

  it("swaps the temp row for the server row IN PLACE (order preserved)", () => {
    const next = replaceItemId(withTemp(), "optimistic-x", server);
    expect(next.items.map((i) => i.id)).toEqual(["i1", "srv1", "i2"]);
  });

  it("re-keys the temp row's cell values onto the real id", () => {
    const next = replaceItemId(withTemp(), "optimistic-x", server);
    expect(next.cellValues.some((c) => c.item_id === "optimistic-x")).toBe(
      false,
    );
    const carried = next.cellValues.find((c) => c.item_id === "srv1");
    expect((carried!.value as { text: string }).text).toBe("typed");
  });

  it("appends the server row when the temp row is already gone (no-op swap)", () => {
    const next = replaceItemId(baseCache(), "optimistic-gone", server);
    expect(next.items.map((i) => i.id)).toEqual(["i1", "i2", "srv1"]);
  });

  it("is idempotent when the realtime echo already inserted the real row", () => {
    const echoed = withTemp();
    const withEcho: BoardCache = {
      ...echoed,
      items: [...echoed.items, server],
    };
    const next = replaceItemId(withEcho, "optimistic-x", server);
    expect(next.items.filter((i) => i.id === "srv1")).toHaveLength(1);
    expect(next.items.some((i) => i.id === "optimistic-x")).toBe(false);
    expect(next.items.map((i) => i.id)).toEqual(["i1", "i2", "srv1"]);
  });

  it("does not mutate the input cache", () => {
    const before = withTemp();
    replaceItemId(before, "optimistic-x", server);
    expect(before.items.map((i) => i.id)).toEqual(["i1", "optimistic-x", "i2"]);
  });

  it("keeps one cell per (item, column) when the echo already wrote the same cell", () => {
    // Kanban quick-add writes a status cell on the TEMP row; the realtime echo
    // can insert the real row AND its cell before the action resolves. Re-keying
    // the temp cell then produced two entries for (srv1, c1) — and the two
    // readers disagree: `buildCellMap` is last-wins, `upsertCellValue`
    // first-match, so a later edit patched the copy the grid doesn't read.
    const echoed = withTemp();
    const withEcho: BoardCache = {
      ...echoed,
      items: [...echoed.items, server],
      cellValues: [
        ...echoed.cellValues,
        {
          item_id: "srv1",
          column_id: "c1",
          value: { text: "from-echo" },
          updated_at: "2026-06-25T15:42:00Z",
        },
      ],
    };

    const next = replaceItemId(withEcho, "optimistic-x", server);

    const forCell = next.cellValues.filter(
      (c) => c.item_id === "srv1" && c.column_id === "c1",
    );
    expect(forCell).toHaveLength(1);
    // Last entry wins, matching `buildCellMap` — the echo is the server's own
    // value and lands after the re-keyed temp cell.
    expect((forCell[0].value as { text: string }).text).toBe("from-echo");
  });
});

describe("buildCellMap", () => {
  const cells = [
    { item_id: "i1", column_id: "c1", value: { optionId: "o1" } },
    { item_id: "i1", column_id: "c2", value: 5 },
    { item_id: "i2", column_id: "c1", value: null },
  ] as never[];

  it("keys values by item:column for O(1) lookup", () => {
    const map = buildCellMap(cells);
    expect(map.get(cellKey("i1", "c2"))).toBe(5);
    expect(map.get(cellKey("i1", "c1"))).toEqual({ optionId: "o1" });
    expect(map.get(cellKey("i2", "c9"))).toBeUndefined();
  });

  it("uses a colon-delimited key", () => {
    expect(cellKey("i1", "c2")).toBe("i1:c2");
  });
});

const dep1: CacheDependency = {
  id: "dep1",
  org_id: "o1",
  board_id: "b1",
  predecessor_board_id: "b1",
  predecessor_id: "i1",
  successor_id: "i2",
  type: "FS",
  created_at: "2026-06-16T00:00:00Z",
};

describe("addDependency", () => {
  it("appends a new dependency", () => {
    const next = addDependency(baseCache(), dep1);
    expect(next.dependencies).toHaveLength(1);
    expect(next.dependencies[0].id).toBe("dep1");
  });

  it("is idempotent — does not duplicate an existing dep id", () => {
    const withOne = addDependency(baseCache(), dep1);
    const withTwo = addDependency(withOne, dep1);
    expect(withTwo.dependencies).toHaveLength(1);
  });

  it("does not mutate the input cache (immutable)", () => {
    const input = baseCache();
    addDependency(input, dep1);
    expect(input.dependencies).toHaveLength(0);
  });
});

describe("removeDependency", () => {
  it("removes a dependency by id", () => {
    const withOne = addDependency(baseCache(), dep1);
    const next = removeDependency(withOne, "dep1");
    expect(next.dependencies).toHaveLength(0);
  });

  it("is a no-op when the dependency is absent", () => {
    const next = removeDependency(baseCache(), "nonexistent");
    expect(next.dependencies).toHaveLength(0);
  });
});

function col(
  id: string,
  position: number,
  over: Partial<CacheColumn> = {},
): CacheColumn {
  return {
    id,
    org_id: "o",
    board_id: "b",
    kind: "text",
    name: id,
    settings: {},
    position,
    width: null,
    created_at: "2026-06-17T00:00:00Z",
    updated_at: "2026-06-17T00:00:00Z",
    ...over,
  } as CacheColumn;
}
function cache(columns: CacheColumn[]): BoardCache {
  return {
    board: { id: "b", org_id: "o" } as BoardCache["board"],
    groups: [],
    columns,
    items: [],
    cellValues: [
      { item_id: "i", column_id: "a" } as BoardCache["cellValues"][number],
    ],
    dependencies: [],
    attachments: [],
    timeEntries: [],
    relationLinks: [],
    mirrorTargetCells: [],
    mirrorTargetColumns: [],
  };
}

describe("column cache mutators", () => {
  it("insertColumn appends + keeps position order + de-dupes by id", () => {
    let c = insertColumn(cache([col("a", 0)]), col("b", 1));
    expect(c.columns.map((x) => x.id)).toEqual(["a", "b"]);
    c = insertColumn(c, col("z", -1));
    expect(c.columns.map((x) => x.id)).toEqual(["z", "a", "b"]); // re-sorted
    c = insertColumn(c, col("a", 0));
    expect(c.columns).toHaveLength(3); // de-dupe
  });
  it("replaceColumn swaps by id (covers rename + width) and re-sorts", () => {
    const c = replaceColumn(
      cache([col("a", 0)]),
      col("a", 0, { name: "Renamed", width: 300 }),
    );
    expect(c.columns[0].name).toBe("Renamed");
    expect(c.columns[0].width).toBe(300);
  });
  it("removeColumn drops the column AND its cell values", () => {
    const c = removeColumn(cache([col("a", 0)]), "a");
    expect(c.columns).toHaveLength(0);
    expect(c.cellValues).toHaveLength(0); // 'a' cell removed
  });
  it("removeColumn clears the work tracking settings that named it", () => {
    const before = cache([col("a", 0), col("b", 1)]);
    const c = removeColumn(
      {
        ...before,
        board: {
          ...before.board,
          work_due_column_id: "a",
          work_owner_column_id: "a",
          work_start_column_id: "b",
        },
      },
      "a",
    );
    // The database nulls them on delete, so the board returns to the guess.
    expect(c.board.work_due_column_id).toBeNull();
    expect(c.board.work_owner_column_id).toBeNull();
    expect(c.board.work_start_column_id).toBe("b");
  });
});

describe("insertGroup", () => {
  function withGroup(): BoardCache {
    return {
      ...baseCache(),
      groups: [
        {
          id: "g1",
          board_id: "b1",
          name: "Group 1",
          color: "#0073ea",
          position: 0,
        } as never,
      ],
    };
  }

  it("inserts in position order, not insertion order", () => {
    const next = insertGroup(withGroup(), {
      id: "g0",
      board_id: "b1",
      name: "Group 0",
      color: "#0073ea",
      position: -1,
    } as never);
    expect(next.groups.map((g) => g.id)).toEqual(["g0", "g1"]);
  });

  it("appends when its position is greatest", () => {
    const next = insertGroup(withGroup(), {
      id: "g2",
      board_id: "b1",
      name: "Group 2",
      color: "#0073ea",
      position: 1,
    } as never);
    expect(next.groups.map((g) => g.id)).toEqual(["g1", "g2"]);
  });

  it("is idempotent — does not duplicate an existing group id", () => {
    const next = insertGroup(withGroup(), {
      id: "g1",
      board_id: "b1",
      name: "Group 1",
      color: "#0073ea",
      position: 0,
    } as never);
    expect(next.groups).toHaveLength(1);
  });

  it("does not mutate the input cache (immutable)", () => {
    const input = withGroup();
    insertGroup(input, {
      id: "g2",
      board_id: "b1",
      name: "Group 2",
      color: "#0073ea",
      position: 1,
    } as never);
    expect(input.groups).toHaveLength(1);
  });
});

describe("replaceGroup position sort", () => {
  function twoGroups(): BoardCache {
    return {
      ...baseCache(),
      groups: [
        {
          id: "g1",
          board_id: "b1",
          name: "G1",
          color: "#0073ea",
          position: 0,
        } as never,
        {
          id: "g2",
          board_id: "b1",
          name: "G2",
          color: "#0073ea",
          position: 1,
        } as never,
      ],
    };
  }

  it("re-sorts by position after a replace (covers reorder)", () => {
    const next = replaceGroup(twoGroups(), {
      id: "g1",
      board_id: "b1",
      name: "G1",
      color: "#0073ea",
      position: 2,
    } as never);
    expect(next.groups.map((g) => g.id)).toEqual(["g2", "g1"]);
  });
});

describe("removeGroup", () => {
  function cache(): BoardCache {
    return {
      board: { id: "b1", org_id: "o1", name: "B" } as never,
      groups: [
        {
          id: "g1",
          board_id: "b1",
          name: "G1",
          color: "#0073ea",
          position: 0,
        } as never,
        {
          id: "g2",
          board_id: "b1",
          name: "G2",
          color: "#0073ea",
          position: 1,
        } as never,
      ],
      columns: [],
      items: [
        { id: "i1", board_id: "b1", group_id: "g1", name: "One" } as never,
        { id: "i2", board_id: "b1", group_id: "g2", name: "Two" } as never,
      ],
      cellValues: [
        {
          item_id: "i1",
          column_id: "c1",
          org_id: "o1",
          board_id: "b1",
          value: { text: "x" },
        } as never,
        {
          item_id: "i2",
          column_id: "c1",
          org_id: "o1",
          board_id: "b1",
          value: { text: "y" },
        } as never,
      ],
      dependencies: [],
      attachments: [],
      timeEntries: [],
      relationLinks: [],
      mirrorTargetCells: [],
      mirrorTargetColumns: [],
    };
  }

  it("removes the group, its items, and those items' cell values", () => {
    const next = removeGroup(cache(), "g1");
    expect(next.groups.map((g) => g.id)).toEqual(["g2"]);
    expect(next.items.map((i) => i.id)).toEqual(["i2"]);
    expect(next.cellValues.map((c) => c.item_id)).toEqual(["i2"]);
  });

  it("does not mutate the input cache (immutable)", () => {
    const input = cache();
    removeGroup(input, "g1");
    expect(input.groups).toHaveLength(2);
    expect(input.items).toHaveLength(2);
  });
});

describe("removeItem", () => {
  it("removes the item and its cell values", () => {
    const next = removeItem(baseCache(), "i1");
    expect(next.items.some((i) => i.id === "i1")).toBe(false);
    expect(next.cellValues.some((c) => c.item_id === "i1")).toBe(false);
    expect(next.items.some((i) => i.id === "i2")).toBe(true);
  });

  it("cascades to subitems of the removed parent", () => {
    const cache = baseCache();
    cache.items.push({
      id: "sub1",
      board_id: "b1",
      group_id: "g1",
      parent_id: "i1",
      name: "Sub",
    } as never);
    cache.cellValues.push({
      item_id: "sub1",
      column_id: "c1",
      org_id: "o1",
      board_id: "b1",
      value: { text: "x" },
    } as never);
    const next = removeItem(cache, "i1");
    expect(next.items.some((i) => i.id === "sub1")).toBe(false);
    expect(next.cellValues.some((c) => c.item_id === "sub1")).toBe(false);
  });

  it("clearColumnWidths nulls every saved width and the Name width", () => {
    const untouched = col("b", 1);
    const start: BoardCache = {
      ...cache([col("a", 0, { width: 300 }), untouched]),
      board: {
        id: "b",
        org_id: "o",
        name_column_width: 420,
      } as BoardCache["board"],
    };
    const next = clearColumnWidths(start);
    expect(next.columns.map((c) => c.width)).toEqual([null, null]);
    expect(next.board.name_column_width).toBeNull();
    // A column that was already auto keeps its identity (no needless churn).
    expect(next.columns[1]).toBe(untouched);
    // Immutable.
    expect(start.columns[0].width).toBe(300);
    expect(start.board.name_column_width).toBe(420);
  });
});

function attachment(
  id: string,
  over: Partial<CacheAttachment> = {},
): CacheAttachment {
  return {
    id,
    org_id: "o1",
    board_id: "b1",
    item_id: "i1",
    column_id: "c1",
    uploaded_by: "u1",
    storage_path: `o1/b1/i1/c1/${id}.txt`,
    file_name: `${id}.txt`,
    mime_type: "text/plain",
    size_bytes: 4,
    created_at: "2026-06-19T00:00:00Z",
    ...over,
  } as CacheAttachment;
}

describe("files-column attachment cache mutators", () => {
  it("prependColumnFile adds newest-first and de-dupes by id", () => {
    let c = prependColumnFile(baseCache(), attachment("a1"));
    expect(c.attachments.map((a) => a.id)).toEqual(["a1"]);
    c = prependColumnFile(c, attachment("a2"));
    expect(c.attachments.map((a) => a.id)).toEqual(["a2", "a1"]); // prepended
    c = prependColumnFile(c, attachment("a1"));
    expect(c.attachments).toHaveLength(2); // de-dupe
  });

  it("removeColumnFile removes by id (no-op when absent)", () => {
    const seeded = prependColumnFile(baseCache(), attachment("a1"));
    expect(removeColumnFile(seeded, "a1").attachments).toHaveLength(0);
    expect(removeColumnFile(seeded, "nope").attachments).toHaveLength(1);
  });

  it("filesForCell filters by item + column", () => {
    let c = prependColumnFile(baseCache(), attachment("a1"));
    c = prependColumnFile(c, attachment("a2", { column_id: "c2" }));
    c = prependColumnFile(c, attachment("a3", { item_id: "i2" }));
    expect(filesForCell(c, "i1", "c1").map((a) => a.id)).toEqual(["a1"]);
    expect(filesForCell(c, "i1", "c2").map((a) => a.id)).toEqual(["a2"]);
    expect(filesForCell(c, "i9", "c1")).toHaveLength(0);
  });
});

const entry = (id: string, item = "i1", col = "c1"): CacheTimeEntry =>
  ({
    id,
    org_id: "o",
    board_id: "b",
    item_id: item,
    column_id: col,
    user_id: "u",
    started_at: "2026-06-20T00:00:00Z",
    ended_at: null,
    duration_secs: null,
    created_at: "2026-06-20T00:00:00Z",
  }) as CacheTimeEntry;

it("filters entries for a (item,column) cell", () => {
  const cache = {
    timeEntries: [entry("a"), entry("b", "i2")],
  } as unknown as BoardCache;
  expect(timeEntriesForCell(cache, "i1", "c1").map((e) => e.id)).toEqual(["a"]);
});
it("prepend is idempotent on id", () => {
  let cache = { timeEntries: [] } as unknown as BoardCache;
  cache = prependTimeEntry(cache, entry("a"));
  cache = prependTimeEntry(cache, entry("a"));
  expect(cache.timeEntries).toHaveLength(1);
});
it("upsertTimeEntry inserts when absent, replaces when present", () => {
  let cache = { timeEntries: [] } as unknown as BoardCache;
  cache = upsertTimeEntry(cache, entry("a"));
  expect(cache.timeEntries).toHaveLength(1);
  const updated = { ...entry("a"), duration_secs: 3600 };
  cache = upsertTimeEntry(cache, updated as CacheTimeEntry);
  expect(cache.timeEntries).toHaveLength(1);
  expect(cache.timeEntries[0].duration_secs).toBe(3600);
});
it("removeTimeEntry removes by id, no-op when absent", () => {
  let cache = {
    timeEntries: [entry("a"), entry("b")],
  } as unknown as BoardCache;
  cache = removeTimeEntry(cache, "a");
  expect(cache.timeEntries.map((e) => e.id)).toEqual(["b"]);
  cache = removeTimeEntry(cache, "nope");
  expect(cache.timeEntries).toHaveLength(1);
});

describe("moveItemToGroup position", () => {
  function cacheWithG2(): BoardCache {
    return {
      ...baseCache(),
      groups: [
        {
          id: "g2",
          board_id: "b1",
          name: "G2",
          color: "#0073ea",
          position: 1,
        } as never,
      ],
      items: [
        ...baseCache().items,
        {
          id: "s1",
          board_id: "b1",
          group_id: "g1",
          name: "Sub",
          position: 0,
          parent_id: "i1",
        } as never,
        {
          id: "i3",
          board_id: "b1",
          group_id: "g2",
          name: "Three",
          position: 2,
          parent_id: null,
        } as never,
      ],
    };
  }

  it("places at the explicit position when given", () => {
    const next = moveItemToGroup(cacheWithG2(), "i1", "g2", 4.5);
    const moved = next.items.find((i) => i.id === "i1")!;
    expect(moved.group_id).toBe("g2");
    expect(moved.position).toBe(4.5);
    // subitems are dragged into the new group along with their parent
    expect(next.items.find((i) => i.id === "s1")!.group_id).toBe("g2");
  });

  it("appends (maxPos + 1) when position omitted", () => {
    // g2 already holds a top-level item at position 2 in cacheWithG2()
    const next = moveItemToGroup(cacheWithG2(), "i1", "g2");
    const moved = next.items.find((i) => i.id === "i1")!;
    expect(moved.position).toBe(3);
    // subitems are dragged into the new group along with their parent
    expect(next.items.find((i) => i.id === "s1")!.group_id).toBe("g2");
  });
});

describe("CacheCellValue", () => {
  /**
   * Compile-time guard. Task 5 narrowed the server payload's `cell_values`
   * projection to `(item_id, column_id, value, updated_at)`, but the client
   * cache type kept claiming the full row — so the five
   * `payload as unknown as BoardCache` casts at the view boundaries laundered
   * rows with no `board_id`/`org_id` into a type that promised them. Pin the
   * two shapes together so they can't drift again.
   */
  type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
  const cacheCellMatchesPayload: Exact<CacheCellValue, BoardCellValue> = true;

  it("is exactly the narrowed BoardPayload cell shape", () => {
    expect(cacheCellMatchesPayload).toBe(true);
  });
});
