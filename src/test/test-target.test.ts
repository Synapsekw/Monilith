import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configureE2e, e2eCredentials } from "../../e2e/support/e2e-target";
import { integrationTargetReady, loadIntegrationEnv } from "./integration-env";
import { readTestEnv, resolveTestPostgres } from "./test-target";
import { SUPABASE_PROJECT_REFS } from "../lib/supabase/project-refs";

const isolated = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anonymous-test",
  SUPABASE_SERVICE_ROLE_KEY: "admin-test",
  PULSE_TEST_DB: "1",
};
const live = "https://" + SUPABASE_PROJECT_REFS.dev + ".supabase.co";
const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
  vi.unstubAllEnvs();
});

function inheritLiveSettings() {
  for (const key of Object.keys(isolated)) vi.stubEnv(key, "ambient");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", live);
  vi.stubEnv("PULSE_TEST_DB", "1");
  vi.stubEnv("PULSE_E2E_ALLOW_DEV", "1");
}

describe("test project isolation", () => {
  it("does not fill gaps in the test file using inherited or local secrets", () => {
    inheritLiveSettings();
    const folder = mkdtempSync(join(tmpdir(), "test-target-"));
    folders.push(folder);
    writeFileSync(
      join(folder, ".env.local"),
      "SUPABASE_SERVICE_ROLE_KEY=local",
    );
    expect(readTestEnv(folder)).toEqual({});
    writeFileSync(
      join(folder, ".env.test"),
      "PULSE_TEST_DB=1\nNEXT_PUBLIC_SUPABASE_ANON_KEY=anon\nNEXT_PUBLIC_SUPABASE_URL=" +
        isolated.NEXT_PUBLIC_SUPABASE_URL,
    );
    const env = readTestEnv(folder);
    loadIntegrationEnv(env);
    expect(integrationTargetReady()).toBe(false);
    expect(process.env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    expect(() => configureE2e(env)).toThrow(/test/i);
  });

  it("runs public browser specs without provisioning or live credentials", () => {
    inheritLiveSettings();
    configureE2e({});
    expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe("http://127.0.0.1:54321");
    expect(process.env.SUPABASE_SERVICE_ROLE_KEY).not.toBe("ambient");
    expect(e2eCredentials().hasSecrets).toBe(false);
  });

  it("pins the app and browser to the same project and checks the effective target", () => {
    inheritLiveSettings();
    configureE2e(isolated);
    expect(process.env).toMatchObject(isolated);
    expect(e2eCredentials()).toMatchObject({
      hasSecrets: true,
      SUPABASE_URL: isolated.NEXT_PUBLIC_SUPABASE_URL,
      SERVICE_ROLE_KEY: "admin-test",
      ANON_KEY: "anonymous-test",
    });
    process.env.NEXT_PUBLIC_SUPABASE_URL = live;
    expect(() => e2eCredentials()).toThrow();
    expect(() =>
      configureE2e({ ...isolated, NEXT_PUBLIC_SUPABASE_URL: live }),
    ).toThrow();
  });

  it("derives the SQL destination only from the validated test origin", () => {
    const env = {
      ...isolated,
      PULSE_TEST_DB_PASSWORD: "test",
      DEV_SUPABASE_DB_URL: "unused",
    };
    expect(resolveTestPostgres(env)).toEqual({
      host: "db.abcdefghijklmnopqrst.supabase.co",
      port: "5432",
      password: "test",
    });
    expect(
      resolveTestPostgres({
        ...env,
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      }),
    ).toMatchObject({ host: "127.0.0.1", port: "54322" });
    expect(
      resolveTestPostgres({ ...env, NEXT_PUBLIC_SUPABASE_URL: live }),
    ).toBeUndefined();
    expect(
      resolveTestPostgres({ ...env, PULSE_TEST_DB_PASSWORD: undefined }),
    ).toBeUndefined();
  });

  it("does not let browser specs reload a different project", () => {
    for (const file of readdirSync("e2e").filter((name) =>
      name.endsWith(".spec.ts"),
    )) {
      const source = readFileSync(join("e2e", file), "utf8");
      expect(
        /dotenv\.config|process\.env\.(?:NEXT_PUBLIC_SUPABASE|SUPABASE_SERVICE_ROLE)/.test(
          source,
        ),
        file,
      ).toBe(false);
      if (source.includes("createClient("))
        expect(source, file).toContain("e2eCredentials()");
    }
  });
});
