import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveTestPostgres } from "@/test/test-target";
import { runTestSql } from "@/test/test-sql";

// This test writes synthetic data inside a rolled-back transaction. Its
// destination is derived from the same test project as the HTTP suites.
const database = resolveTestPostgres();

describe.skipIf(!database)("private → shared folder copy-forward", () => {
  it("dedupes by (workspace, trim(lower(name))), votes boards, breaks ties by created_at, backfills dashboards", () => {
    const migDir = join(process.cwd(), "supabase/migrations");
    const file = readdirSync(migDir).find((f) =>
      f.endsWith("_private_folders_copy_forward.sql"),
    );
    expect(file).toBeDefined();
    const sql = readFileSync(join(migDir, file as string), "utf8");
    const block = sql
      .split("-- copy-forward:begin")[1]
      ?.split("-- copy-forward:end")[0];
    expect(block).toBeTruthy();
    const template = readFileSync(
      join(process.cwd(), "scripts/sql/verify-folder-copy-forward.sql"),
      "utf8",
    );
    // A second `:copy_forward` anywhere in the file (a comment mentioning it,
    // say) would swallow the substitution and leave the real placeholder as
    // an unset psql variable — a confusing syntax error rather than a clear
    // failure. Pin it.
    expect(template.split(":copy_forward")).toHaveLength(2);
    const script = template.replace(":copy_forward", block as string);
    const out = runTestSql(database!, script);
    expect(out).toContain("copy-forward verification passed");
  });
});
