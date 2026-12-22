import "server-only";
import { z } from "zod";
import {
  compareShellVersions,
  validateDesktopRelease,
  type DesktopRelease,
} from "./release-contract";

const origin = "https://releases.monolith.works/desktop";
const firstSigned = "1.1.0";

// The publisher adds this exact pair only after both installers and both ZIPs
// pass Gatekeeper and are available. Never follow download URLs from YAML.
export async function getDesktopRelease(): Promise<DesktopRelease | null> {
  try {
    const res = await fetch(origin + "/latest-mac.yml", {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const text = await res.text();
    const version =
      /^version: (\d{1,6}\.\d{1,6}\.\d{1,6})\r?\nmonolithNotarized: true\r?\n/.exec(
        text,
      )?.[1];
    if (!version || compareShellVersions(version, firstSigned) < 0) return null;
    const release = {
      minSupportedShell: "1.0.0",
      latestShell: version,
      notes: "Install the signed Mac app once to enable automatic updates.",
      downloads: {
        macArm64: origin + "/Monolith-" + version + "-arm64.dmg",
        macX64: origin + "/Monolith-" + version + "-x64.dmg",
      },
    };
    return validateDesktopRelease(release).length ? null : release;
  } catch {
    // A feed outage must never lock out an installed app.
    return null;
  }
}

// The Windows preview has no updater. Its manifest supplies a version and
// checksum only. Installer paths always come from this application.
const windowsPreview = z.strictObject({
  version: z.string().regex(/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});

async function getWindowsPreview() {
  try {
    const res = await fetch(origin + "/windows-preview.json", {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const { version, sha256 } = windowsPreview.parse(await res.json());
    return {
      version,
      sha256,
      url: origin + "/Monolith-" + version + "-windows-x64.exe",
    };
  } catch {
    return null;
  }
}

export async function getDesktopReleases() {
  const [mac, windows] = await Promise.all([
    getDesktopRelease(),
    getWindowsPreview(),
  ]);
  return { mac, windows };
}

export type DesktopReleases = Awaited<ReturnType<typeof getDesktopReleases>>;
