import {
  loadIntegrationEnv,
  integrationTargetReady,
} from "../../src/test/integration-env";
import { readTestEnv, type TestEnv } from "../../src/test/test-target";

// Both configs run before Playwright starts Next. Inherit these settings in
// the child processes instead of serializing credentials in reporter config.
export function configureE2e(env: TestEnv = readTestEnv()) {
  loadIntegrationEnv(env);
  if (integrationTargetReady()) return;
  if (Object.keys(env).length > 0) {
    throw new Error(
      "E2E requires a complete, marked disposable project in .env.test.",
    );
  }
  // Next validates this at boot, even for public pages. Keep .env.local out.
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-placeholder";
}

// Check the actual values at the point of use, even for a directly run spec.
export function e2eCredentials() {
  const {
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
    PULSE_TEST_DB,
  } = process.env;
  if (!PULSE_TEST_DB && SERVICE_ROLE_KEY === "test-placeholder") {
    return {
      hasSecrets: false,
      SUPABASE_URL: undefined,
      ANON_KEY: undefined,
      SERVICE_ROLE_KEY: undefined,
    };
  }
  if (!integrationTargetReady()) {
    throw new Error(
      "Refusing E2E provisioning outside the configured test project.",
    );
  }
  return { hasSecrets: true, SUPABASE_URL, ANON_KEY, SERVICE_ROLE_KEY };
}
