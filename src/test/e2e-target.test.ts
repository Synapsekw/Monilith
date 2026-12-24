import { afterEach, describe, expect, it, vi } from "vitest";
import { SUPABASE_PROJECT_REFS } from "@/lib/supabase/project-refs";
import { e2eCredentials } from "../../e2e/support/e2e-target";

const DEV_URL = `https://${SUPABASE_PROJECT_REFS.dev}.supabase.co`;
const PROD_URL = `https://${SUPABASE_PROJECT_REFS.prod}.supabase.co`;
const THROWAWAY_URL = "https://abcdefghijklmnopqrst.supabase.co";

function credentialsFor(url: string | undefined, marker: string | undefined) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("PULSE_TEST_DB", marker);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-public");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service");
  return e2eCredentials();
}

afterEach(() => vi.unstubAllEnvs());

describe("browser provisioning", () => {
  it.each([DEV_URL, PROD_URL, DEV_URL.toUpperCase(), undefined])(
    "always refuses protected and missing targets (%s)",
    (url) => {
      expect(() => credentialsFor(url, "1")).toThrow(/refusing/i);
    },
  );
  it.each([undefined, "true", "0", ""])(
    "requires explicit opt-in (%s)",
    (marker) => {
      expect(() => credentialsFor(THROWAWAY_URL, marker)).toThrow(/refusing/i);
    },
  );
  it.each([THROWAWAY_URL, "http://localhost:54321"])(
    "permits marked disposable targets (%s)",
    (url) => {
      expect(credentialsFor(url, "1").hasSecrets).toBe(true);
    },
  );
});
