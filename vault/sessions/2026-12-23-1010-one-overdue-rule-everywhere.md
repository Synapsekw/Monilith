---
type: session
date: 2026-12-23-1010
branch: task/one-overdue-rule
trigger: wrapup
status: complete
tags: [session]
related: ["[[2026-11-15-decision-46-one-rule-for-done-due-and-overdue]]", "[[2026-12-22-2319-goals-portfolios-my-work]]"]
---

# One overdue rule for folders, reports and portfolios

## What changed

- Reports count only top-level items as overdue, as folders already did. Items and Complete still count lowest-level items.
- Report tables, spotlights and appendices print linked item names. They were blank.
- Portfolios read the board's due column instead of the latest date on an item. Migration `20261223055416_portfolio_overdue_uses_the_due_column` was applied to DEV on 2026-12-23 with the owner's approval. The live portfolio still shows 4 overdue on the card, the index and the list, and the ledger check passes.

## Before merging

1. Merge `task/planning-screens-redesign` first, then rebase this branch onto it.
2. Regenerate types in the current style (`_portfolio_item_flags` gains `due_date`).
3. Run the four gates again on the rebased branch.

## Known difference

A portfolio keeps its own "What counts as done" per board. The one live placement counts Working on it, Stuck and Pending as done, so it shows 4 overdue where the folder shows 15. Changing that is the owner's choice.

## How to test (for the user)

1. Open a report on a board that has sub-items. The Overdue tile says "Top-level items", and its number matches that board in its folder.
2. Make a report on a board with a column that links to another board. The table shows the linked names.
3. Export the PDF. It shows the same number and names.
