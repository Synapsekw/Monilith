---
type: session
date: 2026-12-24-1144
branch: task/security-dependencies
trigger: wrapup
status: complete
tags: [session]
related:
  - "[[2026-12-23-gotcha-111-mcp-listchanged-default-opens-streams-that-always-time-out]]"
---

# Production dependency updates for launch

## What changed

- `9887a366` updated Next.js and its tooling, MCP, Zod, Vite and Vitest. The new lockfile drops a stale optional SDK dependency while preserving the Google client version.
- Scoped two resolutions to ExcelJS 4.4.0. Next loads the workbook library through Node so the unused optional S3 adapter stays out of the build. Tested the isolated Next server file trace with a workbook round trip.
- The separate desktop checkout received an updater dependency patch. Both production audits returned zero findings on December 24.
- Local Node 24 checks passed with a frozen install, typecheck, lint (one pre-existing file length warning), 15,749 web tests including the optional PDF test, production build and three passing desktop Lighthouse runs. 62 database-backed checks skipped. The 95 separate integration files and signed-in browser tests were outside this run. All 226 migration versions matched.
- The desktop typecheck, 64 tests, build and offline checks passed. No installer was released.

## Why

The launch review prioritized runtime dependencies while preserving the connector repair, board behavior and import/export workflows. The full audits still report development tool findings. Reassess the parent packages before forcing major-version changes into those tools.

## How to test (for the user)

No new user-facing behavior to test. The local suite and production-build checks cover the dependency changes.

## Open threads

- [x] Verify both production lockfiles, the connector regression, workbook reads and PDF generation.
- [ ] Verify release CI. After the owner releases, check a real connector call and confirm timeout rates remain low. Verify desktop installers separately.
- [ ] Establish isolated test data, validate access changes with two accounts and rehearse board and file recovery.
- [ ] Verify new-user invitations, approval, redemption retry and account recovery.
- [ ] Check board re-entry, restore from Trash and account changes while offline.
- [ ] Verify large export completeness and organization-specific Workload totals.

## Next session entry point

Use the local `Monolith-Launch-Checklist.md` alongside the launch review for evidence and acceptance criteria. Begin the next security change by validating test targets before any fixture or browser setup.
