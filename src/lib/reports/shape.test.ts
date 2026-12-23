import { describe, expect, it } from "vitest";
import { computeKpis, shapeReport } from "@/lib/reports/shape";
import type { BoardPayload } from "@/lib/boards/queries";

function fixture(): BoardPayload {
  return {
    board: { id: "b1", name: "Board", org_id: "o1" } as BoardPayload["board"],
    groups: [
      {
        id: "g1",
        board_id: "b1",
        name: "Design",
        color: "#8ea2eb",
        position: 1,
      } as BoardPayload["groups"][number],
    ],
    columns: [
      {
        id: "c1",
        board_id: "b1",
        kind: "status",
        name: "Status",
        settings: { options: [{ id: "s1", label: "Done", color: "#22c55e" }] },
        position: 1,
      } as unknown as BoardPayload["columns"][number],
    ],
    items: [
      {
        id: "i1",
        board_id: "b1",
        group_id: "g1",
        parent_id: null,
        name: "Item A",
        position: 1,
      } as BoardPayload["items"][number],
      {
        id: "i2",
        board_id: "b1",
        group_id: "g1",
        parent_id: null,
        name: "Item B",
        position: 2,
      } as BoardPayload["items"][number],
    ],
    cellValues: [
      {
        item_id: "i1",
        column_id: "c1",
        value: { optionId: "s1" },
      } as unknown as BoardPayload["cellValues"][number],
    ],
    views: [],
    dependencies: [],
    attachments: [],
    timeEntries: [],
    relationLinks: [],
    mirrorTargetCells: [],
    mirrorTargetColumns: [],
  };
}

describe("shapeReport", () => {
  it("groups items and resolves a status cell to display text + option color", () => {
    const model = shapeReport(fixture(), new Map());
    expect(model.groups).toHaveLength(1);
    expect(model.groups[0].rows).toHaveLength(2);
    const cell = model.groups[0].rows[0].cells.get("c1");
    expect(cell?.text).toBe("Done");
    expect(cell?.color).toBe("#22c55e");
  });

  it("computeKpis counts items and % complete off the status column", () => {
    const kpis = computeKpis(fixture(), new Map());
    expect(kpis.itemCount).toBe(2);
    expect(kpis.percentComplete).toBe(50); // 1 of 2 is "Done"
  });

  describe("computeKpis follows the board's Work tracking rule", () => {
    function dated(): BoardPayload {
      const f = fixture();
      f.columns = [
        {
          id: "c1",
          board_id: "b1",
          kind: "status",
          name: "Status",
          settings: {
            options: [
              { id: "s1", label: "Done" },
              { id: "s2", label: "Working" },
              { id: "s3", label: "Cancelled" },
              { id: "s4", label: "Closed" },
            ],
          },
          position: 1,
        },
        { id: "d0", board_id: "b1", kind: "date", name: "Start", position: 2 },
        { id: "d1", board_id: "b1", kind: "date", name: "Due", position: 3 },
      ] as unknown as BoardPayload["columns"];
      const it = (id: string) =>
        ({
          id,
          board_id: "b1",
          group_id: "g1",
          parent_id: null,
          name: id,
          position: 1,
        }) as BoardPayload["items"][number];
      f.items = ["late", "started", "done-late", "cancelled", "closed"].map(it);
      const cv = (item_id: string, column_id: string, value: unknown) =>
        ({ item_id, column_id, value }) as BoardPayload["cellValues"][number];
      f.cellValues = [
        cv("late", "c1", { optionId: "s2" }),
        cv("late", "d1", { date: "2026-01-10" }),
        // Started in the past, due in the future: not overdue.
        cv("started", "c1", { optionId: "s2" }),
        cv("started", "d0", { date: "2026-01-01" }),
        cv("started", "d1", { date: "2026-12-31" }),
        cv("done-late", "c1", { optionId: "s1" }),
        cv("done-late", "d1", { date: "2026-01-10" }),
        cv("cancelled", "c1", { optionId: "s3" }),
        cv("cancelled", "d1", { date: "2026-01-10" }),
        // "Closed" is not a done label under the shared guess.
        cv("closed", "c1", { optionId: "s4" }),
        cv("closed", "d1", { date: "2026-01-10" }),
      ];
      return f;
    }

    it("counts overdue from date CELL OBJECTS in the due column (it used to be always 0)", () => {
      const kpis = computeKpis(dated(), new Map(), "2026-06-01");
      // late + closed; not started (future due), not done-late, not cancelled.
      expect(kpis.overdueCount).toBe(2);
    });

    it("nothing is overdue before the due dates", () => {
      expect(computeKpis(dated(), new Map(), "2026-01-10").overdueCount).toBe(
        0,
      );
    });

    it("done is the shared guess: Done and Cancelled, not Closed", () => {
      expect(
        computeKpis(dated(), new Map(), "2026-06-01").percentComplete,
      ).toBe(40);
    });

    it("uses the configured status column, done options and due column", () => {
      const f = dated();
      f.board = {
        ...f.board,
        work_status_column_id: "c1",
        work_done_option_ids: ["s4"],
        work_due_column_id: "d0",
      } as BoardPayload["board"];
      const kpis = computeKpis(f, new Map(), "2026-06-01");
      // Only "Closed" is done now: 1 of 5.
      expect(kpis.percentComplete).toBe(20);
      // Due column is Start: only "started" has a (past) date there.
      expect(kpis.overdueCount).toBe(1);
    });
  });

  it("counts only TOP-LEVEL items as overdue, unlike the leaf-based totals", () => {
    const f = fixture();
    f.columns = [
      ...f.columns,
      { id: "d1", board_id: "b1", kind: "date", name: "Due", position: 2 },
    ] as unknown as BoardPayload["columns"];
    const item = (id: string, parent_id: string | null) =>
      ({
        id,
        board_id: "b1",
        group_id: "g1",
        parent_id,
        name: id,
        position: 1,
      }) as BoardPayload["items"][number];
    // Two late parents (one also has late children), one parent on time with a
    // late child.
    f.items = [
      item("late", null),
      item("late-parent", null),
      item("late-child-1", "late-parent"),
      item("late-child-2", "late-parent"),
      item("fine-parent", null),
      item("late-child-3", "fine-parent"),
    ];
    f.cellValues = f.items.map(
      (i) =>
        ({
          item_id: i.id,
          column_id: "d1",
          value: { date: i.id === "fine-parent" ? "2026-12-31" : "2026-01-10" },
        }) as unknown as BoardPayload["cellValues"][number],
    );
    const kpis = computeKpis(f, new Map(), "2026-06-01");
    expect(kpis.overdueCount).toBe(2);
    expect(kpis.itemCount).toBe(4);
  });

  it("counts LEAF items — a status-less parent header doesn't dilute completion", () => {
    // Board shape like QCC: a header parent (no status) with two subitems that
    // carry the status. KPIs should count the 2 leaves, not the header.
    const base = fixture();
    const parent = {
      id: "p1",
      board_id: "b1",
      group_id: "g1",
      parent_id: null,
      name: "Phase 1",
      position: 1,
    } as unknown as BoardPayload["items"][number];
    const sub1 = {
      id: "s-a",
      board_id: "b1",
      group_id: "g1",
      parent_id: "p1",
      name: "Task A",
      position: 1,
    } as unknown as BoardPayload["items"][number];
    const sub2 = {
      id: "s-b",
      board_id: "b1",
      group_id: "g1",
      parent_id: "p1",
      name: "Task B",
      position: 2,
    } as unknown as BoardPayload["items"][number];
    base.items = [parent, sub1, sub2];
    base.cellValues = [
      {
        item_id: "s-a",
        column_id: "c1",
        value: { optionId: "s1" }, // "Done"
      } as unknown as BoardPayload["cellValues"][number],
    ];

    const kpis = computeKpis(base, new Map());
    expect(kpis.itemCount).toBe(2); // two leaves, header excluded
    expect(kpis.percentComplete).toBe(50); // 1 of 2 leaves is "Done"

    // The parent's row nests its subitems so the table can render them.
    const model = shapeReport(base, new Map());
    expect(model.groups[0].rows).toHaveLength(1); // the parent
    expect(model.groups[0].rows[0].subitems).toHaveLength(2);
    expect(model.groups[0].rows[0].subitems[0].cells.get("c1")?.text).toBe(
      "Done",
    );
  });
});

describe("shapeReport text column preview", () => {
  function fixtureWithTextColumn(textValue: string): BoardPayload {
    const base = fixture();
    base.columns = [
      ...base.columns,
      {
        id: "c-text",
        board_id: "b1",
        kind: "text",
        name: "Notes",
        settings: {},
        position: 2,
      } as unknown as BoardPayload["columns"][number],
    ];
    base.cellValues = [
      ...base.cellValues,
      {
        item_id: "i1",
        column_id: "c-text",
        value: { text: textValue },
      } as unknown as BoardPayload["cellValues"][number],
    ];
    return base;
  }

  it("strips Markdown syntax from a text cell", () => {
    const model = shapeReport(
      fixtureWithTextColumn("**bold** and _italic_\n- a bullet"),
      new Map(),
    );
    const cell = model.groups[0].rows[0].cells.get("c-text");
    expect(cell?.text).toBe("bold and italic a bullet");
  });

  it("truncates a long text cell with an ellipsis, well short of the raw value", () => {
    const longValue = "word ".repeat(4000).trim(); // ~20,000 chars, board's cap
    const model = shapeReport(fixtureWithTextColumn(longValue), new Map());
    const cell = model.groups[0].rows[0].cells.get("c-text");
    expect(cell?.text).toBeDefined();
    const text = cell!.text;
    expect(text.length).toBeLessThan(210);
    expect(text.endsWith("…")).toBe(true);
    expect(text).not.toBe(longValue);
  });

  it("leaves short, non-text-kind cells (e.g. status) untouched", () => {
    const model = shapeReport(fixtureWithTextColumn("hi"), new Map());
    const statusCell = model.groups[0].rows[0].cells.get("c1");
    expect(statusCell?.text).toBe("Done");
  });
});

describe("shapeReport fullText (Appendix full-data-dump)", () => {
  function fixtureWithTextColumn(textValue: string): BoardPayload {
    const base = fixture();
    base.columns = [
      ...base.columns,
      {
        id: "c-text",
        board_id: "b1",
        kind: "text",
        name: "Notes",
        settings: {},
        position: 2,
      } as unknown as BoardPayload["columns"][number],
    ];
    base.cellValues = [
      ...base.cellValues,
      {
        item_id: "i1",
        column_id: "c-text",
        value: { text: textValue },
      } as unknown as BoardPayload["cellValues"][number],
    ];
    return base;
  }

  it("carries the complete, untruncated value on fullText even when text is bounded", () => {
    // Well over REPORT_TEXT_PREVIEW_MAX (200) so `text` is truncated.
    const longValue = "word ".repeat(4000).trim(); // ~20,000 chars, board's cap
    const model = shapeReport(fixtureWithTextColumn(longValue), new Map());
    const cell = model.groups[0].rows[0].cells.get("c-text");
    expect(cell?.text.length).toBeLessThan(210);
    // fullText is the raw cellToText output — unstripped AND untruncated —
    // the same value CSV/xlsx export round-trips, so the Appendix ("full
    // data dump") is byte-for-byte what's stored, not a lossy preview.
    expect(cell?.fullText).toBe(longValue);
  });

  it("keeps fullText raw (Markdown syntax intact, not stripped) for a short value too", () => {
    const model = shapeReport(
      fixtureWithTextColumn("**bold** and a\n- bullet"),
      new Map(),
    );
    const cell = model.groups[0].rows[0].cells.get("c-text");
    expect(cell?.text).toBe("bold and a bullet"); // preview: stripped
    expect(cell?.fullText).toBe("**bold** and a\n- bullet"); // full: raw
  });

  it('fullText equals text for non-"text" kinds (status), which were never bounded', () => {
    const model = shapeReport(fixtureWithTextColumn("hi"), new Map());
    const statusCell = model.groups[0].rows[0].cells.get("c1");
    expect(statusCell?.fullText).toBe(statusCell?.text);
    expect(statusCell?.fullText).toBe("Done");
  });
});

describe("shapeReport linked names", () => {
  function linked(names: (string | null)[]): BoardPayload {
    const f = fixture();
    f.columns = [
      ...f.columns,
      {
        id: "rel",
        board_id: "b1",
        kind: "relation",
        name: "Milestone",
        settings: { target_board_id: "b2" },
        position: 2,
      },
    ] as unknown as BoardPayload["columns"];
    f.relationLinks = names.map((linkedItemName, n) => ({
      id: `l${n}`,
      itemId: "i1",
      columnId: "rel",
      linkedItemId: `t${n}`,
      linkedItemName,
      // Reverse of array order, so the test sees the sort.
      position: names.length - n,
    }));
    return f;
  }
  const cellOf = (f: BoardPayload, row = 0) =>
    shapeReport(f, new Map()).groups[0].rows[row].cells.get("rel");

  it("shows linked item names in link order", () => {
    const cell = cellOf(linked(["Go live", "Pilot readiness"]));
    expect(cell?.text).toBe("Pilot readiness, Go live");
    expect(cell?.fullText).toBe("Pilot readiness, Go live");
  });

  it("leaves out a link the reader cannot open, and an item without links blank", () => {
    const f = linked(["Pilot readiness", null]);
    expect(cellOf(f)?.text).toBe("Pilot readiness");
    expect(cellOf(f, 1)?.text).toBe("");
  });

  it("prints names as written: a name is not Markdown", () => {
    expect(cellOf(linked(["*Phase* _1_"]))?.text).toBe("*Phase* _1_");
  });

  it("bounds a long list in the table but not in the appendix", () => {
    const names = Array.from({ length: 60 }, (_, n) => `Milestone ${n}`);
    const cell = cellOf(linked(names));
    expect(cell!.text.length).toBeLessThanOrEqual(201);
    expect(cell!.text.endsWith("…")).toBe(true);
    expect(cell!.fullText.split(", ")).toHaveLength(60);
  });
});
