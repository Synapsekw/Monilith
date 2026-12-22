---
type: session
date: 2026-12-22-1433
branch: task/parent-task-rollups
trigger: wrapup
status: complete
tags: [session]
related: ["[[00-north-star]]"]
---

# Parent task deadlines and subtask progress

## What changed

- 954352b4 keeps a collapsed task's deadline and overdue indicator. A blank deadline still shows its subtasks' date span. Dates stay on the same day west of UTC.
- The table and Fields panel use Work tracking to show completed subtasks at 100% until reopened. Parent averages include manual percentages and count blank progress on open subtasks as zero.
- Added five regression tests and an entry in `/updates`. TypeScript and 184 focused tests passed, including a run in America/Los_Angeles.

## Why

Collapsing a task hid its deadline. Adding Percent after work was complete also left the progress bar empty. Both values now come from the loaded board without extra writes.

## How to test (for the user)

1. In the Table view on `develop`, give a task and two subtasks different due dates. Set one subtask to Done and add Percent. Expect 100% on that subtask.
2. Collapse the task. Expect its own deadline and 50% progress. Expand it and enter 40% for the open subtask. Collapse again and expect 70%.
3. Mark the second subtask Done and expect 100% overall. Reopen it and check that 40% returns.

## Open threads

- Production release requires the owner's manual merge.

## Next session entry point

See `BoardTable.test.tsx` for the regression cases and `RollupValueCell.tsx` for the collapsed values.
