import { desktopBuildId } from "@/lib/env.server";
// Same build-time value as the server-rendered notice, including rollbacks.
export function GET() {
  return Response.json(
    { build: desktopBuildId() ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
