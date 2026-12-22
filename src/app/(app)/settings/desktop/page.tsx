import { getDesktopReleases } from "@/lib/desktop/read-release";
import { SettingsSection } from "@/components/settings/settings-section";
import { DesktopDownloads } from "@/components/settings/desktop/desktop-downloads";

export const metadata = { title: "Desktop app · Settings" };

export default async function DesktopSettingsPage() {
  return (
    <SettingsSection
      title="Desktop app"
      description="Download Monolith for Mac or Windows and return to your workspace with a keyboard shortcut."
    >
      <DesktopDownloads {...await getDesktopReleases()} />
    </SettingsSection>
  );
}
