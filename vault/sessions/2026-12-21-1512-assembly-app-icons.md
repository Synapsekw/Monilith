---
type: session
date: 2026-12-21-1512
branch: task/assembly-icon
trigger: wrapup
status: complete
tags: [session]
related: ["[[2026-12-21-1408-mac-release]]"]
---

# Assembly app icons

## What changed
- 93765e50 uses the Assembly M in the collapsed rail, dock and empty states. Ask keeps its spark.
- Browser and install icons match the desktop artwork. The icon generator renders Apple and PWA sizes from the SVG tile.
- Verified centering in light and dark Prism with an empty sidebar fixture.

## Why
The desktop icon and the symbol inside the workspace should be recognizable as the same app.

## How to test (for the user)
1. Open /my-work on develop. Press ⌘ + backslash to collapse the rail. Look for the M above My Work and a spark above the smaller M on Ask.
2. Switch light and dark mode in Preferences and check the icons. Expand the rail to see the original wordmark.

## Open threads
- Production promotion and a signed desktop build with the new icon remain separate releases.

## Next session entry point
See [[2026-12-21-1408-mac-release]] for desktop distribution.
