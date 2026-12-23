---
type: session
date: 2026-12-22-2240
branch: task/ipad-web-app
trigger: wrapup
status: complete
tags: [session, ipad, touch, integrations]
related: ["[[2026-12-22-2137-ipad-web-app]]", "[[2026-06-28-1822-ipad-touch-foundation]]"]
---

# iPad touch fixes and integration checks

## What changed

- Restricted dashboard layout saves to completed edits. Isolated each AI approval, cleared provider drafts on a switch and added confirmation before validation.
- Corrected the date grid and Gantt hit areas. Added calendar drop targets, tap rescheduling and interrupted gesture handling. Finger drag requires a hold.
- Kept actions accessible in the label and webhook editors, the Ask drawer and report preview. Enlarged touch controls in settings, planning, navigation, administration and the public pages.
- Added a decline path to OAuth consent, a touch fallback for MCP copying and a direct download for signed attachments.
- Verified the seven audit reproductions with local WebKit fixtures. All 24 signed-out route and size combinations passed. The new settings and download checks include cancellation, multiple providers and failed lookups.
- The full run passed 15,415 unit tests including PDF export and 56 tenant fixture tests including cleanup. Six conformance checks passed on retry after a setup timeout. TypeScript, lint and the production build passed. Desktop Chrome verified mouse and keyboard behavior.
- Kept changes unstaged and uncommitted at the owner’s request. No public changelog or deployment for this local pass.

## Why

A Home Screen installation makes touch the main way to use Monolith. An accidental layout save, a neighboring hit target or the wrong approval can change a team’s data even when the screen looks correct.

## How to test

1. In iPad Safari, open /download on the develop build. Choose Share and Add to Home Screen. Launch Monolith and check the same instructions in Settings. Use a test workspace.
2. On iPad, edit a dashboard, rotate and narrow the window without moving anything. Confirm no change after reopening. Move one widget and verify it persists.
3. Tap the edges of adjacent dates and task menus, then change the date of a test calendar item by tap. Swipe a Kanban lane, hold to drag, and cancel with another finger. Confirm that viewers cannot move items.
4. In landscape and Split View, edit twenty labels and three webhook actions. Confirm that the last field and Save remain accessible with the keyboard up. Use a disposable test receiver.
5. Approve one of two AI proposals twice rapidly. Verify it runs once and the other stays available. Switch providers with an unsaved dummy key and expect an empty field. Cancel OAuth or revocation and confirm that the account remains unchanged.

## Release verification

- On 2026-12-23 10:57, integrated the active organisation, planning columns, shared controls and [[2026-12-23-1010-assistant-permissions]] changes from develop. Each Quick Action card gets a separate one-use proposal ID. A double tap cannot resubmit the same card.
- The combined build passed 15,638 tests with PDF export enabled, typecheck, lint and a production build. The existing BoardTableInner length warning remains. All seven blocker reproductions, the other touch checks, 24 public page and size combinations and desktop Chrome checks passed. The DEV ledger check passed.
- The owner requested a draft release PR for manual merge. Review the complete develop delta before merging. The Today reminder migration waits until the planning role changes ship.

## Open threads

- Verify Home Screen installation, the iPadOS soft keyboard, Pencil, trackpad, Files and actual integration handoffs on a physical iPad with designated test accounts. Browser tests used synthetic data and simulated service responses.

## Next session entry point

Use the draft release PR and Documents/Monolith/artifacts/ipad-touch-release to review the combined changes. Run the device walkthrough above before release.
