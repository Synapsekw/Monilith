---
type: adr
date: 2026-12-22
status: accepted
tags: [decision, work-tracking, my-work, workload, data-model]
related:
  [
    "[[2026-11-15-decision-46-one-rule-for-done-due-and-overdue]]",
    "[[2026-08-02-decision-32-production-runs-the-dev-database]]",
  ]
---

# decision-47: One Owner, Support, Start and Due column per board

**Date:** 2026-12-22
**Decided by:** owner
**Status:** accepted. Migration `20261222180153_owner_support_planning_columns` is applied to DEV.
The Today part is deferred (see below).

## Context

Every surface picked its own People and date columns: any People column (My Work, Today), the first
by position (folder health, board health, digest) or an arbitrary one (Workload). Workload also used
the first date column, which on most boards is Start, so a whole task landed on its start day. The
item header showed the creator under the label OWNER.

## Decision

- Each board resolves one Owner, Support, Start and Due column. `boards.work_*_column_id` holds an
  explicit choice; null means automatic.
- Automatic goes by column name, and ties go to the oldest column (`created_at`, then `id`). It never
  uses position, so reordering columns cannot change a role.
- The rule lives in SQL in the view `board_work_columns`, with a TypeScript twin in
  `src/lib/boards/work-guess.ts`. Change both together; `work-roles.sql.test.ts` and
  `scripts/sql/verify-work-roles.sql` pin them.
- An owner is accountable: due groups, planned hours and health count owners only. Someone who only
  supports an item sees it under Supporting in My Work and gets no planned hours.

## Consequences

- An item with only a support person counts as having no owner.
- `get_my_open_work_v2` is a new function because the deployed app still calls `get_my_open_work`.
  Drop the old one after the release.
- **Today is unchanged for now.** Owners-only reasons would remove 229 reminders for 6 people. The
  owner chose to hold that back until Supporting in My Work is live on `main`. The SQL is in the
  Rollout section of `docs/superpowers/specs/2026-12-22-owner-support-planning-dates-design.md`.
- The app has nowhere to give one person hours on an item, so supporters show none.
