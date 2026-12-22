# Windows desktop preview

The Windows step of the [desktop design](2026-08-05-desktop-app-macos-windows-design.md) uses the same sandboxed Electron shell and live workspace as Mac. The owner selected a public **unsigned preview with manual updates** while Windows signing is unavailable. Limit this release to x64 and label it beside the download, including the possible Windows warning. No automatic native Windows downloads. Hosted changes still arrive on reload.

## User experience

Show macOS Apple Silicon, macOS Intel and Windows x64 together on the public download page and in Settings → Desktop app. Preserve the Mac installation help and signed update channel. Keep the Windows warning and manual update instructions separate. The Windows Help menu opens the download page in a browser. Opening a monolith link should launch or focus the same app. A per-user installer registers this protocol and cleans it up on uninstall.

## Boundaries and performance

The Windows runner produces an NSIS installer and a small JSON file containing only a numeric version and the lower-case SHA-256 digest of the tested file. The publisher compares the public file with the artifact before updating windows-preview.json. The web server derives the fixed installer URL from the validated version. Fetch both platform feeds concurrently on first paint with independent timeouts and 60 second revalidation. Failure of one feed leaves the other available. No database reads or interaction fetches. Keep the legacy Mac contract unchanged.

## Execution DAG

The shell changes, NSIS packaging and web changes have independent worktrees and tests. Their interface is the filename Monolith-<version>-windows-x64.exe and the JSON fields version and sha256 at releases.monolith.works/desktop. Build shell + package together on Windows, test install, startup, sandbox, menu and uninstall, then publish immutable bytes and verify the manifest. Check the web integration against the public artifact and run project gates before the owner promotes develop. The Windows build and the serialized web gates determine the release time.
