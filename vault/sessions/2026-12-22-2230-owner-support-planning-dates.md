---
type: session
date: 2026-12-22-2230
branch: task/owner-support-dates
trigger: wrapup
status: complete
tags: [session]
related: ["[[2026-12-22-decision-47-one-owner-support-start-and-due-column-per-board]]"]
---

# Owner, support and planning dates mean one thing

## What changed

- Each board has one Owner, Support, Start and Due column, set in the Work tracking window or guessed from column names. Column order no longer matters.
- Migration `20261222180153_owner_support_planning_columns` is applied to DEV, which serves the live site. Folder and board health were identical before and after.
- My Work has a Supporting group. Workload plans hours for owners, from start to due.
- Board Intelligence, the assistant and its rule drafts use the same owner and due columns.
- Automation recipes that mention the owner or due date prefill the board's own columns.
- The item header says CREATED BY instead of OWNER for the creator.

## Why

A board with an Owner and a Support column gave different answers on different screens. This is step 2 of the feature-complete batch.

## How to test (for the user)

Wait for the release, or run `develop` locally once this is merged. It uses the live data, so use a test board.

1. Open an item. The chip in its header reads CREATED BY.
2. On a board with an Owner and a Support column, open the board menu and choose Work tracking. Owner, Support, Start and Due each show the column picked automatically, and a box says how many items have an owner.
3. Drag the Support column in front of Owner and open the window again. The choices are the same.
4. Create an item, set a colleague as Owner, yourself as Support, and give it start and due dates.
5. Open My Work. The item is in Supporting, not in a due-date group.
6. Open Workload. The hours are on the owner, from start to due. You have none for that item.
7. As the owner, open My Work. The item is in its due-date group.

## Open threads

- **After the release:** the second migration that makes Today's due reminders owners-only. The SQL is in the spec's Rollout section.
- After the release, drop the old `get_my_open_work`.
- Not tried in a signed-in browser: the Chrome extension was not connected, and the built-in browser has no login. The window and My Work were checked as rendered pages with test data at desktop and phone widths.
- Two owners on one item each still plan its full hours. Overdue counting is step 3.

## Next session entry point

The Today migration once Supporting is live on `main`, then step 3 of the batch.
