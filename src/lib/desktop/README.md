# Mac releases

The desktop app loads the live workspace from www.monolith.works. A successful web deployment changes what opens on the next launch or reload. An open workspace checks the production build every five minutes while visible and offers a refresh. No native rebuild is needed for hosted changes.

The separate Synapsekw/monolith-desktop project signs and notarizes Mac releases. Its publisher verifies the DMGs and update ZIPs before writing latest-mac.yml last. The first two lines identify the numeric version and mark the verified release. The web app reads only those fields and constructs both download paths on the fixed releases.monolith.works origin.

- /download and Settings → Desktop app share the same installer links.
- /desktop-release.json remains public for legacy clients. A missing or unverified feed returns 503 without installer links. The app can still start.
- /desktop-build.json supplies a short Vercel commit identifier to the desktop refresh notice.

Keep the minimum at 1.0.0 until a separate compatibility decision. Versions 1.0.x require a one-time manual replacement. Later native releases use signed ZIPs, checked at startup and hourly and installed on quit.
