import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { WORK_GUESS_SQL } from "./work-guess";

// Owner, support and start are resolved in ONE place, public.board_work_columns
// (twin: resolveWorkRule in work-guess.ts). These tests turn red when the view
// and the shared patterns drift, or a reader goes back to picking a people or
// date column on its own.
const MIGRATIONS = path.resolve(__dirname, "../../../supabase/migrations");
const stripSqlComments = (sql: string) =>
  sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
const squash = (sql: string) => sql.replace(/\s+/g, " ").trim();
const files = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => stripSqlComments(readFileSync(path.join(MIGRATIONS, f), "utf8")));

function latest(re: RegExp, group: number): string {
  let last: string | undefined;
  for (const sql of files)
    for (const m of sql.matchAll(re)) last = m[group] ?? "";
  if (last === undefined) throw new Error(`no definition matches ${re}`);
  return squash(last);
}
const viewBody = (name: string) =>
  latest(
    new RegExp(
      `create\\s+(?:or\\s+replace\\s+)?view\\s+public\\.${name}\\b([^;]*);`,
      "gi",
    ),
    1,
  );
const functionBody = (name: string) =>
  latest(
    new RegExp(
      `create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${name}\\s*\\([^$]*?\\$(\\w*)\\$([\\s\\S]*?)\\$\\1\\$`,
      "gi",
    ),
    2,
  );

const S = WORK_GUESS_SQL;

describe("public.board_work_columns", () => {
  it("runs under the caller's RLS", () => {
    expect(viewBody("board_work_columns")).toContain("security_invoker = true");
  });

  it("owner: configured, else owner-like names, never a support-like one", () => {
    expect(viewBody("board_work_columns")).toContain(
      squash(`and c.kind = 'people'
        and (c.id = b.work_owner_column_id
          or (b.work_owner_column_id is null
            and c.id is distinct from b.work_support_column_id
            and c.name !~* '${S.supportName}'))
        order by coalesce(c.name ~* '${S.ownerName}', false) desc,
          c.created_at asc, c.id asc
        limit 1 ) oc on true`),
    );
  });

  it("support: configured, else a support-like name other than the owner", () => {
    expect(viewBody("board_work_columns")).toContain(
      squash(`and (c.id = b.work_support_column_id
          or (b.work_support_column_id is null
            and c.id is distinct from oc.id
            and c.name ~* '${S.supportName}'))
        order by c.created_at asc, c.id asc
        limit 1 ) su on true`),
    );
  });

  it("start: configured, else a start-like name other than the due column", () => {
    expect(viewBody("board_work_columns")).toContain(
      squash(`and c.kind = 'date'
        and (c.id = b.work_start_column_id
          or (b.work_start_column_id is null
            and c.id is distinct from b.work_due_column_id
            and c.name ~* '${S.beginName}'))
        order by c.created_at asc, c.id asc
        limit 1 ) st on true`),
    );
  });

  it("never looks at a column's position", () => {
    expect(viewBody("board_work_columns")).not.toContain("position");
  });
});

describe("readers of the roles", () => {
  it.each(["items_with_role", "_work_item_flags", "workload_rollup"])(
    "%s reads the view and picks no column itself",
    (name) => {
      const body = functionBody(name);
      expect(body).toContain("from public.board_work_columns w");
      expect(body).not.toContain("position");
      expect(body).not.toContain("kind = 'people'");
      expect(body).not.toContain("kind = 'date'");
    },
  );

  it("Today's due reasons are for owned items only", () => {
    const body = functionBody("get_focus_today_v2");
    expect(body).toContain("from public.items_with_role(");
    expect(body).toContain("where r.is_owner");
    expect(body).not.toContain("items_assigned_to");
  });

  it("My Work sorts owned items first, before the limit", () => {
    expect(functionBody("get_my_open_work_v2")).toMatch(
      /order by m\.is_owner desc, f\.due_date asc nulls last, f\.item_id limit/,
    );
  });

  it("workload ignores a start column that is also the due column", () => {
    expect(functionBody("workload_rollup")).toContain(
      "wc.start_column_id is distinct from f.due_column_id",
    );
  });
});
