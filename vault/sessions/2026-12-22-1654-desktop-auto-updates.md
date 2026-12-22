---
type: session
date: 2026-12-22-1654
branch: task/desktop-update-bell
trigger: wrapup
status: complete
tags: [session, desktop, windows, notifications]
related: ["[[2026-12-22-1600-windows-desktop-preview]]", "[[2026-12-21-1408-mac-release]]"]
---

# Desktop and cloud updates

## What changed

Every production deployment is available to both shells and the browser. A visible workspace checks every five minutes. The bell links to a refresh for workspace changes and to the platform download for native updates. Refresh waits for confirmation and pending saves. A safe sidebar navigation can also load the latest deployment.

The Windows 1.2.0 updater verifies signed metadata with a pinned public key and installs on quit. The installer remains unsigned by Authenticode. The private key stays on the release Mac. Future native releases follow the desktop repository's release guide.

## How to test

1. On Windows 1.1.1 use Settings → Desktop app to install 1.2.0 once. Check Help → Check for Updates… after reopening.
2. Keep a workspace visible through a production release. Within five minutes open the bell, select the refresh notice and cancel. Save any draft, then choose Refresh now. Expect the notice to disappear.
3. When a newer native release exists, open its notice. Check the Windows or Mac section of Desktop app settings. The other platform should not trigger a notice.

## Release notes

Web promotion requires the owner's manual merge. Browser and desktop users share the same hosted workspace. A native version bump is needed only for changes to the installed app.
