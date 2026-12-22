---
type: session
date: 2026-12-22-1747
branch: task/folder-visibility
trigger: wrapup
status: complete
tags: [session]
related: []
---

# Folder visibility follows sharing

## What changed

- In `0c97fb6d`, the sidebar, command palette and dashboard picker use the same workspace and access checks. Members and guests see their shared folders and the parents of boards they can read. Creators, owners and admins retain their management rights.
- A direct board grant shows a read-only parent with just the accessible boards. A folder grant includes current and future boards. Revoking one grant preserves the other.
- Applied `20261222133742_folder_visibility_by_access.sql` to the live DEV database. The ledger matched all 219 files. No existing shares changed.
- Type checking and 904 focused tests passed. Isolated PostgreSQL tests with synthetic members reproduced the original failure and verified grants, revocations, archives, moves, deactivation and tenant isolation.
- Added a public /updates entry explaining folder visibility after joining an organization.

## Why

Joining an organization filled a member’s sidebar with unrelated folders. A guest with a direct board share could lose the folder path entirely. Both the cached navigation and the database now check what the person can open.

## How to test (for the user)

1. Run `pnpm dev` on `develop` and use two browser profiles at http://localhost:3000. As owner, put boards A and B in one folder and create an unrelated folder. In Settings → Members, invite a fresh account as Member. Accept in the second profile. Neither folder should appear in the sidebar or ⌘K.
2. Share only A with the member and refresh the second profile. Its folder should contain A alone. The member cannot rename the folder or open B using its URL.
3. Use the folder’s ⋯ → Share folder and add that member. Refresh and check both boards appear. Add C to the folder and confirm it appears too.
4. Remove the folder share. Refresh to see just A in its folder. Remove A’s direct share and refresh again. The folder disappears.

## Open threads

- The owner releases the app through a manual merge into main. The previous sidebar can still list folder names until that release.
- The hosted integration suites require a designated test database. Used isolated local SQL fixtures instead of live accounts.
- Supabase type regeneration produced only generator changes to computed fields, JSON nullability and no-argument functions. The new output failed unrelated board type checks. Verified identical API shapes after normalizing those differences and retained the compatible generated file.
- Refreshed the local plan board. Publishing the external copy requires the Claude Artifact tool.

## Next session entry point

Check `src/lib/folders/workspace-nav.ts` and `src/lib/folders/folder-members.rls.integration.test.ts` for the visibility and revocation cases.
