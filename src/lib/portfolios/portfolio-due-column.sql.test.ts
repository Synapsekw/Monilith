import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Portfolios, folders and reports show the same overdue total because all
// three read the board's one due column (decision-46). The numbers on live
// data are checked by scripts/sql/dry-run-portfolio-due-column.sql.
const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const migration = read(
  "supabase/migrations/20261223055416_portfolio_overdue_uses_the_due_column.sql",
);

function body(name: string): string {
  const at = migration.search(
    new RegExp(`create (or replace )?function public\\.${name}\\(`),
  );
  expect(at, name).toBeGreaterThan(-1);
  const from = migration.indexOf("$$", at);
  return migration.slice(from, migration.indexOf("$$", from + 2));
}

describe("portfolio due column migration", () => {
  it("is previewed verbatim by its dry run", () => {
    expect(read("scripts/sql/dry-run-portfolio-due-column.sql")).toContain(
      `-- >>> MIGRATION BODY BEGIN\n${migration}-- <<< MIGRATION BODY END`,
    );
  });

  it("takes the due date from item_facts and counts top-level items only", () => {
    const flags = body("_portfolio_item_flags");
    expect(flags).toContain("from public.item_facts f");
    expect(flags).toContain("i.parent_id is null");
    expect(flags).toContain(
      "(not it.is_done and it.due_date is not null and it.due_date < p_today)",
    );
  });

  it("lists overdue items by the same date the number uses", () => {
    const list = body("portfolio_overdue_items");
    expect(list).toContain("public._portfolio_item_flags(");
    expect(list).toContain("'due_on', p.due_date");
    expect(list).not.toContain("item_end");
  });

  it("keeps the access checks and grants", () => {
    expect(body("_portfolio_item_flags")).toContain("can_read_board(");
    expect(body("portfolio_overdue_items")).toContain("auth_user_full_orgs()");
    expect(migration).toMatch(
      /revoke execute on function public\._portfolio_item_flags\(uuid\[\], date\)\s+from public, anon, authenticated;/,
    );
    expect(migration).toMatch(
      /revoke execute on function public\.portfolio_overdue_items\([^)]*\)\s+from public, anon;/,
    );
    expect(migration).toMatch(
      /grant execute on function public\.portfolio_overdue_items\([^)]*\)\s+to authenticated, service_role;/,
    );
  });
});
