import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Behaviour on live data is checked by scripts/sql/dry-run-my-work-page.sql.
const ROOT = path.resolve(__dirname, "../../..");
const migration = readFileSync(
  path.join(ROOT, "supabase/migrations/20261222190633_my_work_page.sql"),
  "utf8",
);
const dryRun = readFileSync(
  path.join(ROOT, "scripts/sql/dry-run-my-work-page.sql"),
  "utf8",
);

describe("my work page migration", () => {
  it("is previewed verbatim by its dry run", () => {
    expect(dryRun).toContain(
      `-- >>> MIGRATION BODY BEGIN\n${migration}-- <<< MIGRATION BODY END`,
    );
  });

  it("reads the shared rules under the caller's own access", () => {
    expect(migration).toContain("security invoker");
    expect(migration).toContain("public.item_facts f");
    expect(migration).toContain("public.items_with_role(");
    expect(migration).toMatch(/revoke execute on function[\s\S]*public, anon/);
  });

  it("cuts the page after filtering, in an order that ends in the item id", () => {
    expect(migration.indexOf("limit v_limit")).toBeGreaterThan(
      migration.indexOf("b.due_key = p_due"),
    );
    expect(migration).toMatch(/lower\(h\.name\), h\.item_id\n\s+\) as rn/);
  });
});
