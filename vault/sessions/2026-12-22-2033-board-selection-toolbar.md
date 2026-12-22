---
type: session
date: 2026-12-22-2033
branch: task/board-selection-overlay
trigger: wrapup
status: complete
tags: [session]
related: []
---

# Board selection actions stay above Board Total

## What changed

- In `3201f4b3`, `BoardTableInner` gives the table scroller its own stacking context. The sticky rows keep their order inside it. The floating selection toolbar stays in front.
- Added a regression test in `BoardTable.test.tsx` and a fix entry for `/updates`. Type checking and 119 focused tests passed.
- Reproduced the overlap with 75 sample items in the Mac app’s Electron runtime. After the fix, all five controls received clicks before and after scrolling at three window sizes. Canceled the delete prompt and checked that the footer menu still opens after clearing the selection.

## Why

Board Total intercepted clicks on the upper part of every selection action. The Mac app loads the shared web UI, so the fix needs a web release only.

## How to test (for the user)

1. After release, reload Monolith on Mac and open an editable board in Table view with enough rows to scroll. Board Total should stay pinned.
2. Check one item, then another. Scroll down and sideways. The toolbar should remain fully visible and show two selected items.
3. Open Move to and press Escape. Click Delete, then Cancel. Clear the selection and check that the toolbar disappears and the summary menu opens.

## Open threads

- The owner releases the fix by merging the promotion PR. The local plan board was refreshed. The external Claude Artifact tool was unavailable.

## Next session entry point

For future layering checks, test the toolbar with the sticky footer and both scrollbars visible.
