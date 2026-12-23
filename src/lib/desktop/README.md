# Desktop releases

The desktop app loads the live workspace from www.monolith.works. A successful web deployment changes what opens on the next launch or reload. No native rebuild is needed for hosted changes.

## Workspace updates

Every signed-in workspace checks for changes after mounting and every five minutes while visible and online. Browsers request only the build from `/desktop-build.json?workspace=1`. A desktop shell with a known installed version requests `/desktop-build.json`, which also includes the latest Mac and Windows versions. Both requests omit credentials and bypass the browser cache. The server and workspace share the Vercel deployment ID, falling back to the Next deployment ID or a short commit identifier. If the initial ID is unavailable, the first successful build check supplies a baseline.

The bell shows a workspace refresh when the deployment changes, including on rollback. The toast also appears on Ask, which has its own layout without a bell. Refresh asks for confirmation and waits for pending mutations. A click through the main sidebar can load the new deployment on the way to a different page when no editor, dialog or mutation is active. Polling alone never reloads a workspace.

A newer desktop release adds a link to the matching installers in Settings. Older shells without a platform are Mac clients. The bell and native badge include unread updates. Opening a notice or choosing Mark all read saves the most recently read version per account and channel in local storage on that device.

`/download` and Settings → Desktop & iPad read both release feeds in parallel. Each read has a 2.5-second timeout and a 60-second cache lifetime. A failed read hides only that platform’s links and leaves workspace update detection available.

## iPad

Both pages show Safari’s Add to Home Screen instructions independently of installer availability. The site manifest launches the standalone web app at `/`, so it uses the usual sign-in and workspace routing. The Apple touch icon comes from `src/app/apple-icon.png`. No desktop release is needed to update the iPad web app.

## Windows x64 preview

Version 1.1.1 requires one manual upgrade via the installer. Starting with 1.2.0, Monolith checks at launch and hourly, downloads updates automatically and installs on quit. Users can also choose Help → Check for Updates… in the desktop app.

Monolith signs the native update metadata. The Windows installer remains unsigned by Authenticode, so the page retains its SmartScreen warning. The publisher separately supplies `windows-preview.json` on `https://releases.monolith.works/desktop/` with exactly two fields, a numeric `version` in major.minor.patch form and a lowercase 64-character hexadecimal `sha256`. The server derives `Monolith-<version>-windows-x64.exe` on that same origin. The page shows the checksum for comparison.

## Mac

The separate Synapsekw/monolith-desktop project signs and notarizes Mac releases. Its publisher verifies the DMGs and update ZIPs before writing latest-mac.yml last. The first two lines identify the numeric version and mark the verified release. The web app reads only those fields and constructs both download paths on the fixed releases.monolith.works origin.

/desktop-release.json remains public for legacy Mac clients. A missing or unverified Mac feed returns 503 without installer links. The app can still start.

Keep the minimum at 1.0.0 until a separate compatibility decision. Versions 1.0.x require a one-time manual replacement. Later native releases use signed ZIPs, checked at startup and hourly and installed on quit.
