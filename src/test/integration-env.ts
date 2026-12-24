import {
  isDisposableTarget,
  readTestEnv,
  resolveTestTarget,
  type TestEnv,
} from "./test-target";

// Provisioning and teardown require all credentials from one dedicated file.
// Replace inherited values even when the file is absent or incomplete.
export function loadIntegrationEnv(env: TestEnv = readTestEnv()): void {
  const result = resolveTestTarget(env);
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!result.ok || !key?.trim()) {
    delete process.env.PULSE_TEST_DB;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    return;
  }
  process.env.NEXT_PUBLIC_SUPABASE_URL = result.target.url;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = result.target.anonKey;
  process.env.SUPABASE_SERVICE_ROLE_KEY = key;
  process.env.PULSE_TEST_DB = "1";
}

export function integrationTargetReady(): boolean {
  return (
    resolveTestTarget(process.env).ok &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
  );
}

export function isSafeTestTarget(url: string | undefined): boolean {
  return isDisposableTarget(url, process.env.PULSE_TEST_DB);
}
