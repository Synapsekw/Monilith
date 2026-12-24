import { spawnSync } from "node:child_process";
import type { resolveTestPostgres } from "./test-target";

type TestDatabase = NonNullable<ReturnType<typeof resolveTestPostgres>>;

export function runTestSql(
  database: TestDatabase,
  sql: string,
  fixturePassword?: string,
): string {
  const { host, port, password } = database;
  // No shell, inherited PGHOSTADDR, startup file or passwords on the command line.
  const result = spawnSync(
    "psql",
    [
      "-X",
      "-w",
      "-v",
      "ON_ERROR_STOP=1",
      "-h",
      host,
      "-p",
      port,
      "-U",
      "postgres",
      "-d",
      "postgres",
    ],
    {
      env: {
        NODE_ENV: "test",
        PATH: process.env.PATH,
        PGPASSWORD: password,
        PGCONNECT_TIMEOUT: "10",
        PGSSLMODE: host === "127.0.0.1" ? "disable" : "require",
        PULSE_FIXTURE_PASSWORD: fixturePassword,
      },
      input: sql,
      encoding: "utf8",
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    // psql can echo substituted input on failure.
    const reason = fixturePassword ? "" : result.stderr;
    throw new Error("Test SQL failed. " + reason);
  }
  return result.stdout;
}
