import { getDesktopRelease } from "@/lib/desktop/read-release";

export async function GET() {
  const release = await getDesktopRelease();
  return Response.json(release ?? { minSupportedShell: "1.0.0" }, {
    status: release ? 200 : 503,
    headers: { "Cache-Control": release ? "public, max-age=60" : "no-store" },
  });
}
