import { getDesktopReleases } from "@/lib/desktop/read-release";
import { SettingsSection } from "@/components/settings/settings-section";
import { AppDownloads } from "@/components/settings/desktop/app-downloads";
import { DesktopDownloads } from "@/components/settings/desktop/desktop-downloads";

export const metadata = { title: "Desktop & iPad · Settings" };

export default async function DesktopSettingsPage() {
  return (
    <SettingsSection
      title="Desktop & iPad"
      description="Download Monolith for Mac or Windows, or add the web app to your iPad Home Screen."
    >
      <AppDownloads>
        <DesktopDownloads {...await getDesktopReleases()} />
      </AppDownloads>
    </SettingsSection>
  );
}
