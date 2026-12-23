---
type: session
date: 2026-12-22-2319
branch: task/planning-screens-redesign
trigger: wrapup
status: complete
tags: [session]
related: ["[[2026-12-22-2230-owner-support-planning-dates]]", "[[2026-12-22-2330-ui-polish]]"]
---

# Goals, Portfolios and My Work redesign

## What changed

- Goals: summary cards, pace against time, sub-goal levels, a timeline, and a panel that saves each field when you leave it, also when you go Back.
- Portfolios: a card for each portfolio with progress, health and overdue items; the portfolio page has Overview, Boards and Timeline, and a panel to edit a board.
- My Work: Today stays first. Below it, one list of all open work with search, filters, grouping, and status and due date edits in the row, each with Undo.
- Portfolios counts only top-level items as overdue. My Work counts everything assigned, sub-items included.
- Migrations: `20261222184720_portfolio_index_and_overdue_list` and `20261222190633_my_work_page`. The first also replaces `portfolio_rollup`; a rolled-back run on DEV returned identical rows. Both were applied to DEV on 2026-12-23 with the owner’s approval, and the ledger check passes.
- Types: the hosted generator now writes a newer style (`NonNullable<Json>`, `ComputedFields`) that unrelated code does not accept. Its output was converted back to the current style; adopting the new one is a separate task.

## Why

The owner approved the prototype and the overdue rule. Spec: `docs/superpowers/specs/2026-12-22-goals-portfolios-my-work-design.md`.

My Work filters are answered by the database. Filtering loaded rows would miss items that are not loaded yet and give wrong counts.

## What the review changed

Two independent reviewers read the branch and found 21 issues, none critical. The ones worth remembering:

- A panel that opens from the URL also closes with Back, which unmounts a focused field without a blur. `useSavedFields` saves it then.
- `disabled` while saving drops the keyboard focus. The My Work controls use `aria-disabled`.
- A set that is saved whole (goal links) must never be drawn from a failed or cut read, or the next edit deletes the rest.
- `set_goal_links` and `add_portfolio_board` only check that the caller can read a board, not its organization. `boardsRefusal` checks it in the app.

## How to test (for the user)

Wait for the release, or run `develop` locally once this is merged. It uses the live data, so use test goals and items for edits.

1. Open Goals. The cards at the top count what is on track and what needs attention. Click "Needs attention" and the list shows only those goals.
2. Click a goal. Change its name and leave the field. It saves. Change it again and press Back while still in the field: that saves too.
3. Open the Timeline tab. The page does not reload.
4. Open Portfolios. Each card shows progress, health and what needs you first.
5. Open a portfolio and click "Overdue items". The list has the same number of items as the card.
6. Open the Boards tab and click the pencil on a board. Change its priority, and the table follows.
7. Open My Work. The line beside "All my work" says how many items are open and how many are sub-items.
8. Type part of an item name in the search box, then choose a board and a status. The address changes, and a reload keeps the filters.
9. Click the round button beside a test item. It leaves the list, and Undo brings it back.
10. Change a due date in a row, then choose "Clear date". Both can be undone. Change one in the Today section too: it also offers Undo.
11. Open the three screens on a phone. Nothing scrolls sideways.
