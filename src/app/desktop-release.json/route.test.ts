import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { validateDesktopRelease } from "@/lib/desktop/release-contract";
afterEach(() => vi.unstubAllGlobals());
it("gives legacy installs both new disk images without blocking sign-in", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () => new Response("version: 1.1.0\nmonolithNotarized: true\n"),
    ),
  );
  const response = await GET();
  const data = await response.json();
  expect(validateDesktopRelease(data)).toEqual([]);
  expect(data.latestShell).toBe("1.1.0");
  expect(data.minSupportedShell).toBe("1.0.0");
});
it("fails open without serving an unsigned download on a feed error", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("offline", { status: 503 })),
  );
  const response = await GET();
  expect(response.status).toBe(503);
  expect((await response.json()).downloads).toBeUndefined();
});
