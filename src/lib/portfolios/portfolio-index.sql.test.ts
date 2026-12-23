import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The number on a card equals the list behind it because every function reads
// one internal rule. The numbers on live data are checked by
// scripts/sql/dry-run-portfolio-index.sql.
// Later replaced: _portfolio_item_flags and portfolio_overdue_items, see
// portfolio-due-column.sql.test.ts. This dry run is history; do not rerun it.
const ROOT = path.resolve(__dirname, "../../..");
const migration = readFileSync(
  path.join(
    ROOT,
    "supabase/migrations/20261222184720_portfolio_index_and_overdue_list.sql",
  ),
  "utf8",
);
const dryRun = readFileSync(
  path.join(ROOT, "scripts/sql/dry-run-portfolio-index.sql"),
  "utf8",
);

function body(name: string): string {
  const at = migration.search(new RegExp(`function public\\.${name}\\(`));
  expect(at, name).toBeGreaterThan(-1);
  const from = migration.indexOf("$$", at);
  return migration.slice(from, migration.indexOf("$$", from + 2));
}

describe("portfolio index migration", () => {
  it("is previewed verbatim by its dry run", () => {
    expect(dryRun).toContain(
      `-- >>> MIGRATION BODY BEGIN\n${migration}-- <<< MIGRATION BODY END`,
    );
  });

  it("counts through the one internal rule everywhere", () => {
    for (const name of [
      "portfolio_rollup",
      "portfolios_rollup_packed",
      "portfolio_overdue_items",
    ]) {
      expect(body(name)).toContain("public._portfolio_item_flags(");
      // No second copy of the rule.
      expect(body(name)).not.toContain("cell_values");
    }
  });

  it("keeps guests and outsiders out of the new functions", () => {
    expect(body("portfolios_rollup_packed")).toContain("auth_user_full_orgs()");
    expect(body("portfolio_overdue_items")).toContain("auth_user_full_orgs()");
    expect(body("_portfolio_item_flags")).toContain("can_read_board(");
    expect(migration.match(/revoke execute on function/g)).toHaveLength(4);
  });
});
