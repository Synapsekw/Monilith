---
type: session
date: 2026-12-22-1552
branch: task/board-progress-people
trigger: wrapup
status: complete
tags: [session]
related: ["[[00-north-star]]", "[[2026-12-22-1433-parent-task-rollups]]"]
---

# Manual progress and People alignment

## What changed

- cf0f2b10 selects the current percentage on entry in Table and Fields. Not Started contributes zero to the parent average. Clicking that average expands the subtasks.
- ac64d279 aligns single and stacked avatars. Hovering a shortened name shows the full name.
- Added both fixes to `/updates`. TypeScript and 278 focused tests passed. Chromium confirmed Enter, blur and Escape behavior and an 8 px avatar inset at three widths.

## Why

Typing 46 over 20 appended digits and hit the 100% limit. Centering each name and avatar together moved the avatar with the length of the name.

## How to test (for the user)

1. In Table on `develop`, add Percent and two subtasks. Set one to Done and the other to In Progress. Enter 40 for the second, click its percentage, type 60 and press Enter. Collapse the parent and expect 80%.
2. Click 80% to expand. Set the second subtask to Not Started and expect 0% and a collapsed average of 50%. Switch it back to In Progress and expect the saved 60%.
3. Assign people with short and long names on adjacent rows. Check that the avatars line up and hover over a shortened name to see it in full.

## Open threads

The owner merges the release PR after review.

## Next session entry point

See `BoardTable.test.tsx` for status transitions, `fixedPercent` for overrides and `PeopleCell` for alignment.
