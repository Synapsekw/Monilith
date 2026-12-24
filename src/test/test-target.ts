import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { labelSupabaseTarget } from "../lib/supabase/project-refs";

export type TestEnv = Record<string, string | undefined>;

// Read one file as data. Never fill missing fields from the shell or .env.local.
export function readTestEnv(root = process.cwd()): TestEnv {
  const file = resolve(root, ".env.test");
  return existsSync(file) ? parse(readFileSync(file)) : {};
}

export function isDisposableTarget(
  url: string | undefined,
  marker: string | undefined,
): url is string {
  if (!url || marker !== "1") return false;
  if (labelSupabaseTarget(url.toLowerCase()) !== "unknown") return false;

  // Only accept a canonical API origin. Never forward keys to custom hosts,
  // URLs with credentials, paths or query parameters.
  return (
    /^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url) ||
    /^http:\/\/(?:127\.0\.0\.1|localhost):54321\/?$/.test(url)
  );
}

export function resolveTestTarget(env: TestEnv) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (
    !isDisposableTarget(url, env.PULSE_TEST_DB) ||
    !anonKey?.trim() ||
    anonKey === "test-anon-key"
  ) {
    return {
      ok: false,
      reason: "Requires a marked disposable Supabase project in .env.test.",
    } as const;
  }
  return { ok: true, target: { url, anonKey, label: "test" } } as const;
}

// The SQL-only harness has no separate DSN. Derive its destination from the
// same approved API origin to prevent a stale connection to a different DB.
export function resolveTestPostgres(env: TestEnv = readTestEnv()) {
  const result = resolveTestTarget(env);
  const password = env.PULSE_TEST_DB_PASSWORD;
  if (!result.ok || !password) return undefined;
  const { hostname, protocol } = new URL(result.target.url);
  return protocol === "http:"
    ? { host: "127.0.0.1", port: "54322", password }
    : { host: "db." + hostname, port: "5432", password };
}
