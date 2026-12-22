import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

beforeEach(() => {
  vi.stubEnv("VERCEL_DEPLOYMENT_ID", undefined);
  vi.stubEnv("NEXT_DEPLOYMENT_ID", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("reports only the build and verified version numbers", async () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "1234567890abcdef");
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.endsWith("/latest-mac.yml"))
      return new Response("version: 1.1.12\nmonolithNotarized: true\n");
    if (url.endsWith("/windows-preview.json"))
      return Response.json({ version: "1.2.0", sha256: "ab".repeat(32) });
    throw new Error("Unexpected feed");
  });
  const response = await GET(
    new Request("https://example.com/desktop-build.json"),
  );
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({
    build: "1234567890ab",
    mac: "1.1.12",
    windows: "1.2.0",
  });
});

it("still reports the build if both feeds fail", async () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "9876543210ab");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const response = await GET(
    new Request("https://example.com/desktop-build.json"),
  );
  expect(response.ok).toBe(true);
  expect(await response.json()).toEqual({
    build: "9876543210ab",
    mac: null,
    windows: null,
  });
});

it("serves deployment IDs even for same-commit redeploys and skips native reads for browsers", async () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "1234567890abcdef");
  vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_redeploy");
  vi.stubGlobal("fetch", vi.fn());
  const response = await GET(
    new Request("https://example.com/desktop-build.json?workspace=1"),
  );
  expect(await response.json()).toEqual({ build: "dpl_redeploy" });
  expect(fetch).not.toHaveBeenCalled();
});
