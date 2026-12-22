import { getDesktopReleases } from "@/lib/desktop/read-release";
import { desktopBuildId } from "@/lib/env.server";

// Both feeds are bounded, cached and fail independently. Always return the
// deployed build, even when neither platform has a verified release.
export async function GET(request: Request) {
  const build = desktopBuildId() ?? null;
  const headers = { "Cache-Control": "no-store" };
  if (new URL(request.url).searchParams.get("workspace") === "1") {
    return Response.json({ build }, { headers });
  }
  const { mac, windows } = await getDesktopReleases();
  return Response.json(
    {
      build,
      mac: mac?.latestShell ?? null,
      windows: windows?.version ?? null,
    },
    { headers },
  );
}
