import "server-only";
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
