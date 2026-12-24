---
type: session
date: 2026-12-24-1308
branch: task/test-isolation
trigger: wrapup
status: complete
tags: [session]
related:
  - "[[2026-12-24-1144-launch-dependency-security]]"
---

# Launch checks for isolated test targets

## What changed

- Phase 1 reached `develop` at `185f4ced`. Its dependency patch is `012a83d2`. The desktop branch contains `d083417`.
- `f3dc6723` confines Playwright, integration, fixture and anonymous suites to the disposable settings documented in CONTRIBUTING.md. Only an explicit integration run can invoke cleanup.
- Browser configuration runs before Next starts. All 26 authenticated specs use the shared guard. Public navigation assertions follow the existing signup and login controls.
- Fixture seeding and SQL checks derive their database host from the validated project. No schema migrations or UI changes.

## Why

Keep everyday development, CI and release verification independent of customer data. Preserve access checks for a configured test project and clearly identify runs without one.

## How to test (for the user)

No user-facing behavior change. The 102 focused tests and seven public browser checks passed locally. Without an isolated project the 580 integration, 56 fixture and six anonymous checks correctly skipped. The seed scripts ran twice against a temporary PostgreSQL schema. A synthetic database and separate file restore preserved the last edit and file bytes.

## Open threads

- Run the authenticated checks and exercise access revocation on an isolated Supabase project. Synthetic data alone cannot validate hosted access policies or backup coverage.
- Review the combined release after CI. The owner controls the production merge.

## Next session entry point

Continue from the local `Monolith-Launch-Checklist.md`. Finish the operational access and recovery checks before closing Phase 2. Invitations and signup follow.
