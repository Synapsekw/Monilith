import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  dueDateOf,
  guessCompletedOption,
  guessDueColumn,
  guessOwnerColumn,
  guessStartColumn,
  guessStatusColumn,
  guessSupportColumn,
  isOwnerGuessAmbiguous,
  isDoneOption,
  isOverdueOn,
  looksBaselineName,
  looksDueName,
  looksDoneLabel,
  looksStartName,
  resolveWorkRule,
  WORK_GUESS_SQL,
} from "./work-guess";

type Col = {
  id: string;
  name: string;
  kind: string;
  position: number;
  created_at?: string;
};

const date = (id: string, name: string, position: number): Col => ({
  id,
  name,
  kind: "date",
  position,
});

describe("looksDoneLabel", () => {
  it.each([
    ["Done", true],
    ["done", true],
    ["Completed", true],
    ["Complete", true],
    ["Cancelled", true],
    ["Canceled", true],
    ["Done (approved)", true],
    ["Working", false],
    ["Shipped", false],
    ["Stuck", false],
    ["Incomplete", false],
    ["In-complete", false],
    ["Not done", false],
    ["not  done", false],
    ["Not-done", false],
    ["Not complete", false],
    ["Not completed", false],
    ["Undone", false],
    ["Un-done", false],
    ["Uncomplete", false],
    ["Uncompleted", false],
    ["In complete", false],
    ["in  complete", false],
    ["Notdone", false],
    ["Rerun done", true],
  ])("%s -> %s", (label, expected) => {
    expect(looksDoneLabel(label)).toBe(expected);
  });

  it("treats a missing label as open", () => {
    expect(looksDoneLabel(null)).toBe(false);
    expect(looksDoneLabel(undefined)).toBe(false);
    expect(looksDoneLabel("")).toBe(false);
  });
});

describe("looksDueName / looksStartName", () => {
  it.each([
    ["Due", true],
    ["Due date", true],
    ["due", true],
    ["End date", true],
    ["Deadline", true],
    ["Target date", true],
    ["Finish", true],
    ["Calendar", false],
    ["Pending", false],
    ["Vendor", false],
    ["Weekend", false],
    ["Start", false],
    ["Date", false],
    ["due_date", true],
    ["end_date", true],
    ["Due2", true],
    ["(due)", true],
    ["Backend", false],
    ["Friend", false],
    ["Trend", false],
    ["édue", false],
  ])("due-like %s -> %s", (name, expected) => {
    expect(looksDueName(name)).toBe(expected);
  });

  it.each([
    ["Start", true],
    ["Start date", true],
    ["Begin", true],
    ["Kickoff", true],
    ["Created", true],
    ["Restart", false],
    ["Due", false],
    ["start_date", true],
  ])("start-like %s -> %s", (name, expected) => {
    expect(looksStartName(name)).toBe(expected);
  });

  it.each([
    ["Original due", true],
    ["Baseline end", true],
    ["Planned finish", true],
    ["Initial deadline", true],
    ["Previous due", true],
    ["Old due", true],
    ["original_due", true],
    ["Due", false],
    ["Golden", false],
    ["Bold due", false],
    ["Replanned", false],
  ])("baseline-like %s -> %s", (name, expected) => {
    expect(looksBaselineName(name)).toBe(expected);
  });
});

describe("guessDueColumn", () => {
  it("prefers a due-like name over a lower-position start column", () => {
    const cols = [date("a", "Start", 1), date("b", "Due date", 5)];
    expect(guessDueColumn(cols)?.id).toBe("b");
  });

  it("does not prefer a Calendar column just because it contains 'end'", () => {
    const cols = [date("a", "Calendar", 1), date("b", "Deadline", 7)];
    expect(guessDueColumn(cols)?.id).toBe("b");
    const noDue = [date("a", "Start", 1), date("b", "Calendar", 7)];
    expect(guessDueColumn(noDue)?.id).toBe("b");
  });

  it("puts start-like names after neutral ones", () => {
    const cols = [date("a", "Kickoff", 1), date("b", "Milestone", 9)];
    expect(guessDueColumn(cols)?.id).toBe("b");
  });

  it("ranks a baseline due date after the live one, whatever the position", () => {
    const cols = [date("a", "Original due", 1), date("b", "Due", 3)];
    expect(guessDueColumn(cols)?.id).toBe("b");
  });

  it("ranks a baseline due date after a neutral date but before Start", () => {
    const cols = [
      date("s", "Start", 0),
      date("o", "Original due", 1),
      date("m", "Milestone", 5),
    ];
    expect(guessDueColumn(cols)?.id).toBe("m");
    expect(guessDueColumn([cols[0], cols[1]])?.id).toBe("o");
  });

  it("falls back to a lone Original due column", () => {
    expect(guessDueColumn([date("a", "Original due", 4)])?.id).toBe("a");
  });

  it("matches snake_case names", () => {
    const cols = [date("a", "Calendar", 1), date("b", "due_date", 5)];
    expect(guessDueColumn(cols)?.id).toBe("b");
  });

  it("falls back to a lone Start column", () => {
    expect(guessDueColumn([date("a", "Start", 3)])?.id).toBe("a");
  });

  it("breaks ties by age, then id, and never by position", () => {
    const cols: Col[] = [
      { ...date("a", "End", 1), created_at: "2026-03-02T00:00:00+00:00" },
      { ...date("b", "Due", 9), created_at: "2026-03-01T00:00:00+00:00" },
    ];
    expect(guessDueColumn(cols)?.id).toBe("b");
    expect(guessDueColumn([date("b", "Due", 1), date("a", "End", 9)])?.id).toBe(
      "a",
    );
  });

  it("ignores columns that are not date columns", () => {
    const cols: Col[] = [
      { id: "s", name: "Due", kind: "status", position: 0 },
      date("d", "Start", 3),
    ];
    expect(guessDueColumn(cols)?.id).toBe("d");
    expect(guessDueColumn([cols[0]])).toBeUndefined();
  });
});

describe("guessStatusColumn", () => {
  it("takes the lowest-position status column, then id", () => {
    const cols: Col[] = [
      { id: "z", name: "Priority", kind: "status", position: 2 },
      { id: "y", name: "Status", kind: "status", position: 1 },
      { id: "x", name: "Review", kind: "status", position: 1 },
      date("d", "Due", 0),
    ];
    expect(guessStatusColumn(cols)?.id).toBe("x");
  });
});

describe("resolveWorkRule (the three choices item_facts makes per board)", () => {
  const status = (id: string, position: number): Col => ({
    id,
    name: id,
    kind: "status",
    position,
  });
  const columns: Col[] = [
    status("s2", 2),
    status("s1", 1),
    date("start", "Start", 3),
    date("due", "Due", 4),
    date("review", "Review", 5),
    { id: "t", name: "Notes", kind: "text", position: 0 },
  ];
  const none = {
    work_status_column_id: null,
    work_done_option_ids: null,
    work_due_column_id: null,
  };

  it("guesses everything when nothing is configured (or no settings are passed)", () => {
    for (const rule of [
      resolveWorkRule(columns),
      resolveWorkRule(columns, none),
    ]) {
      expect(rule.statusColumn?.id).toBe("s1");
      expect(rule.doneOptionIds).toBeNull();
      expect(rule.dueColumn?.id).toBe("due");
    }
  });

  it("takes the configured status column, done options and due column", () => {
    const rule = resolveWorkRule(columns, {
      work_status_column_id: "s2",
      work_done_option_ids: ["x"],
      work_due_column_id: "review",
    });
    expect(rule.statusColumn?.id).toBe("s2");
    expect(rule.doneOptionIds).toEqual(["x"]);
    expect(rule.dueColumn?.id).toBe("review");
  });

  it("done options apply only while a status column is configured", () => {
    const rule = resolveWorkRule(columns, {
      ...none,
      work_done_option_ids: ["x"],
    });
    expect(rule.statusColumn?.id).toBe("s1");
    expect(rule.doneOptionIds).toBeNull();
  });

  it("a stale or wrong-kind configured column gives no column, never the guess", () => {
    const rule = resolveWorkRule(columns, {
      work_status_column_id: "due", // a date column
      work_done_option_ids: null,
      work_due_column_id: "gone",
    });
    expect(rule.statusColumn).toBeNull();
    expect(rule.dueColumn).toBeNull();
  });
});

describe("owner, support and start columns", () => {
  const col = (
    id: string,
    name: string,
    kind: "people" | "date",
    position = 0,
    created_at?: string,
  ): Col => ({ id, name, kind, position, created_at });
  const plan: Col[] = [
    col("sup", "Support", "people", 1),
    col("own", "Owner", "people", 2),
    col("start", "Start", "date", 3),
    col("due", "Due", "date", 4),
    col("orig", "Original due", "date", 5),
  ];

  it("reads Owner, Support, Start and Due by name", () => {
    const rule = resolveWorkRule(plan);
    expect(rule.ownerColumn?.id).toBe("own");
    expect(rule.supportColumn?.id).toBe("sup");
    expect(rule.startColumn?.id).toBe("start");
    expect(rule.dueColumn?.id).toBe("due");
  });

  it("reordering the columns changes no role", () => {
    const reversed = plan.map((c) => ({ ...c, position: 10 - c.position }));
    const ids = (cols: Col[]) => {
      const r = resolveWorkRule(cols);
      return [r.ownerColumn, r.supportColumn, r.startColumn, r.dueColumn].map(
        (c) => c?.id,
      );
    };
    expect(ids(reversed)).toEqual(ids(plan));

    const unnamed = [
      col("z", "Alice", "people", 1, "2026-01-01T00:00:00+00:00"),
      col("a", "Bob", "people", 2, "2026-01-02T00:00:00+00:00"),
    ];
    expect(guessOwnerColumn(unnamed)?.id).toBe("z");
    expect(
      guessOwnerColumn(unnamed.map((c) => ({ ...c, position: -c.position })))
        ?.id,
    ).toBe("z");
  });

  it("an unnamed people column is the owner, a support-like one never is", () => {
    expect(guessOwnerColumn([col("p", "Person", "people")])?.id).toBe("p");
    expect(guessOwnerColumn([plan[0]])).toBeUndefined();
  });

  it("support and start need a matching name", () => {
    const cols = [
      col("p", "Person", "people"),
      col("q", "Reviewer", "people"),
      col("d", "Created", "date"),
    ];
    expect(guessSupportColumn(cols)).toBeUndefined();
    expect(guessStartColumn(cols)).toBeUndefined();
  });

  it("a lone Start column is the due column, not also the start", () => {
    const rule = resolveWorkRule([plan[2]]);
    expect(rule.dueColumn?.id).toBe("start");
    expect(rule.startColumn).toBeNull();
  });

  it("takes configured columns and never gives one column two roles", () => {
    const rule = resolveWorkRule(plan, {
      work_owner_column_id: "sup",
      work_start_column_id: "orig",
    });
    expect(rule.ownerColumn?.id).toBe("sup");
    expect(rule.supportColumn).toBeNull();
    expect(rule.startColumn?.id).toBe("orig");
    expect(
      resolveWorkRule(plan, { work_support_column_id: "own" }).ownerColumn,
    ).toBeNull();
  });

  it("a stale or wrong-kind configured column gives no column", () => {
    const rule = resolveWorkRule(plan, {
      work_owner_column_id: "due",
      work_support_column_id: "gone",
      work_start_column_id: "own",
    });
    expect(rule.ownerColumn).toBeNull();
    expect(rule.supportColumn).toBeNull();
    expect(rule.startColumn).toBeNull();
  });

  it("flags an owner guess between equally good names", () => {
    const person = (id: string, name: string) => col(id, name, "people");
    expect(isOwnerGuessAmbiguous(plan)).toBe(false);
    expect(
      isOwnerGuessAmbiguous([person("a", "Alice"), person("b", "Bob")]),
    ).toBe(true);
    expect(
      isOwnerGuessAmbiguous([person("a", "Owner"), person("b", "Reviewer")]),
    ).toBe(false);
    expect(isOwnerGuessAmbiguous([person("a", "Alice")])).toBe(false);
  });
});

describe("isDoneOption", () => {
  it("guess: the label decides", () => {
    const rule = { doneOptionIds: null };
    expect(isDoneOption(rule, "a", "Done")).toBe(true);
    expect(isDoneOption(rule, "a", "Cancelled")).toBe(true);
    expect(isDoneOption(rule, "a", "Incomplete")).toBe(false);
    expect(isDoneOption(rule, "a", null)).toBe(false);
    expect(isDoneOption(rule, null, "Done")).toBe(false);
  });

  it("configured: the ids decide, whatever the label says", () => {
    const rule = { doneOptionIds: ["shipped"] };
    expect(isDoneOption(rule, "shipped", "Shipped")).toBe(true);
    expect(isDoneOption(rule, "done", "Done")).toBe(false);
    expect(isDoneOption(rule, "", "Done")).toBe(false);
  });

  it("configured with an empty list: nothing is done", () => {
    expect(isDoneOption({ doneOptionIds: [] }, "done", "Done")).toBe(false);
  });
});

describe("dueDateOf / isOverdueOn", () => {
  it.each([
    [{ date: "2026-03-04" }, "2026-03-04"],
    [{ date: "2026-03-01", end: "2026-03-09" }, "2026-03-09"],
    [{ date: "2026-03-01", end: "" }, "2026-03-01"],
    [{ date: "2026-03-04T08:00:00Z" }, "2026-03-04"],
    [{ date: "2026-02-31" }, null],
    [{ date: "2026-13-01" }, null],
    [{ date: "TBD" }, null],
    [{ date: "2026-03-01", end: "TBD" }, null],
    [{}, null],
    [null, null],
    ["2026-03-04", null],
  ])("%j -> %s", (value, expected) => {
    expect(dueDateOf(value)).toBe(expected);
  });

  it("overdue = open and due strictly before today", () => {
    expect(isOverdueOn("2026-03-04", false, "2026-03-05")).toBe(true);
    expect(isOverdueOn("2026-03-05", false, "2026-03-05")).toBe(false);
    expect(isOverdueOn("2026-03-04", true, "2026-03-05")).toBe(false);
    expect(isOverdueOn(null, false, "2026-03-05")).toBe(false);
  });
});

describe("guessCompletedOption (the option an automation SETS)", () => {
  const o = (label: string) => ({ id: label, label });

  it("prefers a completed option over a cancelled one, whatever the order", () => {
    expect(
      guessCompletedOption([o("Cancelled"), o("Working"), o("Done")])?.label,
    ).toBe("Done");
  });

  it("falls back to a cancelled option when it is the only done-looking one", () => {
    expect(guessCompletedOption([o("Working"), o("Cancelled")])?.label).toBe(
      "Cancelled",
    );
  });

  it("never picks a negated label", () => {
    expect(
      guessCompletedOption([o("Incomplete"), o("Not done")]),
    ).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Parity with SQL. public.item_facts carries its own copy of these rules (the
// view cannot import TypeScript). Two ties, both of which turn red on drift:
//  1. the latest item_facts migration (comments stripped) contains the exact
//     done expression and the exact due-column ORDER BY built from
//     WORK_GUESS_SQL, operators and asc/desc included;
//  2. PARITY below is the one table of expected outcomes. The TS guess must
//     produce each one, and scripts/sql/verify-item-facts.sql must carry a
//     `-- parity:` marker for each case whose next IF asserts that same
//     outcome. Due cases are recomputed from the script's own column inserts.
// ---------------------------------------------------------------------------
const ROOT = path.resolve(__dirname, "../../..");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const VERIFY_PATH = path.join(ROOT, "scripts/sql/verify-item-facts.sql");

/** Expected outcomes, shared by the TS assertions and the verify script. */
const PARITY = {
  labels: [
    ["Done", "done"],
    ["Completed", "done"],
    ["Cancelled", "done"],
    ["Working", "open"],
    ["Shipped", "open"],
    ["Incomplete", "open"],
    ["Not done", "open"],
    ["In complete", "open"],
  ],
  /** Fixture board variable -> name of the date column the guess must pick. */
  due: [
    ["v_board", "Due"],
    ["v_board3", "Due date"],
    ["v_board4", "Calendar"],
    ["v_board5", "Start"],
    ["v_board6", "Due"],
    ["v_board7", "Original due"],
    ["v_board8", "due_date"],
  ],
} as const;

const stripSqlComments = (sql: string) =>
  sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
const squash = (sql: string) => sql.replace(/\s+/g, " ").trim();

function latestItemFactsMigration(): string {
  const defines = /create\s+(or\s+replace\s+)?view\s+public\.item_facts\b/i;
  const hits = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) =>
      stripSqlComments(readFileSync(path.join(MIGRATIONS, f), "utf8")),
    )
    .filter((sql) => defines.test(sql));
  const last = hits.at(-1);
  if (!last) throw new Error("no item_facts view migration found");
  return squash(last);
}

/** The IF condition that follows a `-- parity:` marker line. */
function assertionAfter(sql: string, marker: string): string {
  const at = sql.indexOf(marker);
  if (at < 0) throw new Error(`verify script lacks marker: ${marker}`);
  const rest = stripSqlComments(sql.slice(at + marker.length));
  const m = /\bif\b([\s\S]*?)\bthen\b/i.exec(rest);
  if (!m) throw new Error(`no IF after marker: ${marker}`);
  return squash(m[1]);
}

/** Date columns per fixture board, read from the verify script's inserts. */
function dateColumnsByBoard(sql: string) {
  const re = /\((v_\w+), v_org, (v_\w+), '([^']*)', 'date', (\d+), '\{\}'\)/g;
  const out = new Map<string, Col[]>();
  for (const [, id, board, name, pos] of sql.matchAll(re)) {
    const list = out.get(board) ?? [];
    list.push(date(id, name, Number(pos)));
    out.set(board, list);
  }
  return out;
}

function markers(sql: string, kind: "label" | "due"): string[] {
  const re = new RegExp(`^\\s*-- parity: ${kind} .*$`, "gm");
  return [...sql.matchAll(re)].map((m) => m[0].trim()).sort();
}

describe("parity with public.item_facts", () => {
  const VERIFY_SQL = readFileSync(VERIFY_PATH, "utf8");
  const S = WORK_GUESS_SQL;

  it("the view's done expression is exactly the shared patterns", () => {
    expect(latestItemFactsMigration()).toContain(
      squash(`else so.label ~* '${S.doneLabel}'
               and so.label !~* '${S.notDoneLabel}'
             end, false ) as is_done`),
    );
  });

  it("the view's due-column order is exactly the shared ranking", () => {
    expect(latestItemFactsMigration()).toContain(
      squash(`and c.kind = 'date'
        and (b.work_due_column_id is null or c.id = b.work_due_column_id)
        order by
          coalesce(c.name ~* '${S.dueName}' and c.name !~* '${S.baselineName}', false) desc,
          coalesce(c.name ~* '${S.startName}', false) asc,
          coalesce(c.name ~* '${S.baselineName}', false) asc,
          c.created_at asc, c.id asc
        limit 1`),
    );
  });

  it("the verify script carries exactly the shared label cases", () => {
    expect(markers(VERIFY_SQL, "label")).toEqual(
      PARITY.labels
        .map(([label, outcome]) => `-- parity: label "${label}" => ${outcome}`)
        .sort(),
    );
  });

  it.each(PARITY.labels)("label %s => %s", (label, outcome) => {
    expect(looksDoneLabel(label)).toBe(outcome === "done");
    expect(VERIFY_SQL).toContain(`"label":"${label}"`);
    const cond = assertionAfter(
      VERIFY_SQL,
      `-- parity: label "${label}" => ${outcome}`,
    );
    expect(cond).toContain(`r.status_label is distinct from '${label}'`);
    expect(cond).toContain(`r.is_done is distinct from ${outcome === "done"}`);
  });

  it("the verify script carries exactly the shared due cases", () => {
    expect(markers(VERIFY_SQL, "due")).toEqual(
      PARITY.due
        .map(([board, name]) => `-- parity: due ${board} => "${name}"`)
        .sort(),
    );
  });

  it.each(PARITY.due)("due guess on %s => %s", (board, name) => {
    const columns = dateColumnsByBoard(VERIFY_SQL).get(board) ?? [];
    const picked = guessDueColumn(columns);
    expect(picked?.name).toBe(name);
    const cond = assertionAfter(
      VERIFY_SQL,
      `-- parity: due ${board} => "${name}"`,
    );
    expect(cond).toContain(`r.due_column_id is distinct from ${picked?.id}`);
  });
});

describe("two start-like columns", () => {
  const d = (id: string, name: string, created_at: string) => ({
    id,
    name,
    kind: "date",
    position: 0,
    settings: {},
    created_at,
  });

  it("matches the view: the guess skips only a CONFIGURED due column", () => {
    const columns = [
      d("start", "Start", "2026-01-01T00:00:00Z"),
      d("kick", "Kickoff", "2026-01-02T00:00:00Z"),
    ];
    // Automatic due and automatic start both land on Start, so there is no
    // start. Workload reads it the same way.
    const auto = resolveWorkRule(columns, null);
    expect(auto.dueColumn?.id).toBe("start");
    expect(auto.startColumn).toBeNull();
    const chosen = resolveWorkRule(columns, { work_due_column_id: "start" });
    expect(chosen.startColumn?.id).toBe("kick");
  });
});
