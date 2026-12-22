---
type: session
date: 2026-12-22-1600
branch: task/windows-downloads
trigger: wrapup
status: complete
tags: [session, desktop, windows]
related: ["[[2026-12-21-1408-mac-release]]"]
---

# Windows desktop preview beside Mac

## What changed

- The public download page and Desktop app settings share the same Windows and Mac links. The landing page offers both platforms.
- Windows uses a separate version and SHA-256 manifest. Server-side validation pins the download host and filename. Each feed can fail independently.
- The desktop branch codex/windows-desktop builds and exercises an unsigned x64 installer on Windows. The signed Mac updater and legacy Mac release contract stay separate.

## Why

The owner selected an unsigned preview with manual updates while Windows signing is unavailable. The page warns about SmartScreen and exposes a checksum.

## How to test (for the user)

1. After promotion, visit /download signed out. Expect Apple Silicon and Intel DMGs plus an unsigned Windows x64 preview.
2. On Windows, compare the downloaded executable’s SHA-256 with the page. Install it, sign in and use Ctrl+Shift+M to return to the app.
3. Choose Help → Download Updates. The browser opens /download. Check Settings → Desktop app for the Windows version and both Mac links.

## Open threads

- The website requires the owner’s manual promotion merge. The Windows preview has no native auto-update channel.

## Next session entry point

For the next native release see the desktop repository’s release guide. Keep the manual preview distinct from signed Mac updates.
