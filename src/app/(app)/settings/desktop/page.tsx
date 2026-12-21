import { getDesktopRelease } from "@/lib/desktop/read-release";
import { SettingsSection } from "@/components/settings/settings-section";
import { MacDownloads } from "@/components/settings/desktop/mac-downloads";

export const metadata = { title: "Desktop app · Settings" };

export default async function DesktopSettingsPage() {
  return (
    <SettingsSection
      title="Desktop app"
      description="Bring Monolith to the Dock. Press ⌘⇧M to return to your workspace from anywhere."
    >
      <MacDownloads release={await getDesktopRelease()} />
    </SettingsSection>
  );
}
