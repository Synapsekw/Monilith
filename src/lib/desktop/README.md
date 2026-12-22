# Desktop releases

The desktop app loads the live workspace from www.monolith.works. A successful web deployment changes what opens on the next launch or reload. An open workspace checks the production build every five minutes while visible and offers a refresh. No native rebuild is needed for hosted changes.

/download and Settings → Desktop app read both release feeds in parallel. Each read has a 2.5-second timeout and a 60-second cache lifetime. A failed read hides only that platform’s links. The installed version is compared only with the feed for the platform reported by the bridge. Older shells without a platform are Mac clients. /desktop-build.json supplies a short Vercel commit identifier to the desktop refresh notice.

## Windows x64 preview

The unsigned preview requires manual updates. The publisher supplies `windows-preview.json` on `https://releases.monolith.works/desktop/` with exactly two fields, a numeric `version` in major.minor.patch form and a lowercase 64-character hexadecimal `sha256`. The server derives `Monolith-<version>-windows-x64.exe` on that same origin. The page shows the checksum for comparison and warns that SmartScreen may flag the installer.

## Mac

The separate Synapsekw/monolith-desktop project signs and notarizes Mac releases. Its publisher verifies the DMGs and update ZIPs before writing latest-mac.yml last. The first two lines identify the numeric version and mark the verified release. The web app reads only those fields and constructs both download paths on the fixed releases.monolith.works origin.

/desktop-release.json remains public for legacy Mac clients. A missing or unverified Mac feed returns 503 without installer links. The app can still start.

Keep the minimum at 1.0.0 until a separate compatibility decision. Versions 1.0.x require a one-time manual replacement. Later native releases use signed ZIPs, checked at startup and hourly and installed on quit.
