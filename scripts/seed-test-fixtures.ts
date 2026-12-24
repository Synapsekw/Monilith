import { readFileSync } from "node:fs";
import { readTestEnv, resolveTestPostgres } from "../src/test/test-target";
import { resolveFixtureTarget } from "../src/test/tenant-fixtures";
import { runTestSql } from "../src/test/test-sql";

const env = readTestEnv();
const database = resolveTestPostgres(env);
const fixtures = resolveFixtureTarget(env);
if (!database || !fixtures.ok) {
  throw new Error(
    "Configure a disposable project and both test passwords in .env.test.",
  );
}

// A fresh project applies the migrations before the fixture users exist.
// Replay just the idempotent data seeds once the users have been created.
const sql = [
  "supabase/fixtures/tier2-fixture-users.test.sql",
  "supabase/migrations/20260727094033_seed_tier2_tenant_fixtures.sql",
  "supabase/migrations/20260804084303_seed_tier2_board_thread_fixtures.sql",
  "supabase/migrations/20260804090229_seed_tier2_docked_private_thread.sql",
]
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
runTestSql(
  database,
  "begin;\n" + sql + "\ncommit;\n",
  fixtures.target.password,
);
console.log("Isolated test fixtures seeded.");
