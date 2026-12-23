---
type: session
date: 2026-12-23-1420
branch: task/today-owners-only
trigger: wrapup
status: complete
tags: [session]
related: ["[[2026-12-22-decision-47-one-owner-support-start-and-due-column-per-board]]", "[[2026-12-22-2230-owner-support-planning-dates]]"]
---

# Today reminds owners only

## What changed

- Migration `20261223140300_today_reminds_owners_only` re-creates `get_focus_today_v2` so due, overdue, blocking and quiet reasons go to an item's owner. It was applied to DEV on 2026-12-23, after the release with the Supporting group.
- A supporter still sees an item in Today when it has an unread mention or update for them. `verify-work-roles.sql` checks both cases and passes on DEV.
- The trial run matched the one from 2026-12-22: 229 reminders removed for 6 people.

## Known gap

7 open items have a support person but no owner. Nobody gets a due reminder for them until an owner is set.

## How to test (for the user)

1. On a board with Owner and Support columns, make yourself Support only on an item that is overdue.
2. Open My Work. The item is under Supporting, and Today does not list it.
3. Make yourself Owner of the item and reload. Today can list it as overdue.
