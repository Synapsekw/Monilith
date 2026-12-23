# One overdue rule for folders, reports and portfolios

**Status:** the counting rule was approved by the owner on 2026-12-22 and its release on 2026-12-23.
The migration below is live only after a separate yes, because the live site reads the DEV database.

## Rule

An item is **overdue** when it is open and its due date is before today. Folders, reports and
portfolios count **top-level items only**. My Work counts everything assigned to the person,
sub-items included.

## What differs today

| Surface    | Items            | Due date                 | Done                          | Today                     |
| ---------- | ---------------- | ------------------------ | ----------------------------- | ------------------------- |
| Folders    | top-level        | the board's due column   | the board's Work tracking     | viewer, organisation, UTC |
| Reports    | **lowest level** | the board's due column   | the board's Work tracking     | UTC                       |
| Portfolios | top-level        | **latest of every date** | chosen per board in portfolio | UTC                       |

Folders already follow the rule (`_work_item_flags`), so they need no change. Two things do.

Read-only counts on DEV, 2026-12-23: 1,139 overdue top-level items against 1,210 at the lowest level.
On 9 of 26 boards the latest date is not the due date (206 items, 37 fewer overdue under the
portfolio reading). The only board in a portfolio today is not one of them.

## Design

1. **Reports count top-level items as overdue.** `computeKpis` in `src/lib/reports/shape.ts`. The
   tile says "Top-level items" below the number, the words Portfolios uses. Items, Complete, group
   summaries and charts keep counting lowest-level items: the owner's decision covers overdue only,
   and changing them would alter every report's completion figure.
2. **Reports show linked names.** Relation links are not cell values, so the report's cell lookup is
   overlaid with `relationCellTexts`, the helper the spreadsheet export already uses. Names on boards
   the reader cannot open stay out (they arrive as null). Table and spotlight cells stop at 200
   characters, like text columns; the appendix does not. Both
   inherit the board's own load limits (2,000 links, 1,000 linked names).
3. **Portfolios read the board's due column.** One migration replaces `_portfolio_item_flags`, the
   single function the redesign put the rule in. It takes `due_date` from `public.item_facts` and
   `portfolio_overdue_items` lists and sorts by it. Timeline start and end still span every date.
   This follows decision-46: one due column, never "the latest date wins".

## Differences that stay

- **Done** in a portfolio is the mapping its editor chose per board (decision-46). When it differs
  from the board's Work tracking, the overdue totals differ too. The redesign's board panel shows
  and edits that choice.
- **Archived boards** still placed in a portfolio show no overdue items, as in folders. A report made
  on an archived board still counts them.
- **Today** on a folder is the viewer's date; reports and portfolios use UTC. They can differ for the
  hours between local and UTC midnight.

## Performance and data-fetching budget

No new request on first paint or on any interaction. Reports derive both changes from the board data
already loaded, in one pass over the links. The migration adds one join on `item_facts`, bounded by
the portfolio's boards (at most 200) over `items.board_id`; it is timed in the dry run.

## Rollout

The migration needs `20261222184720_portfolio_index_and_overdue_list` (applied, committed on
`task/planning-screens-redesign`), so this branch merges after that one. It changes functions only.
`scripts/sql/dry-run-portfolio-due-column.sql` runs it on live data and rolls everything back. The app works
with the migration applied or not.

## Tests and execution DAG

- **A** report overdue scope and label, **B** linked names in reports: both edit `shape.ts`, so A then B.
- **C** migration, SQL test and dry run: independent of A and B, can run in parallel.
- **D** rebase onto the redesign, apply the migration after the owner's yes, regenerate types, all four gates, whole-branch
  review: needs A, B, C. Critical path: A, B, D.

Unit tests cover a parent with sub-items on both sides of the rule, an unreadable link, link order,
and the 200-character limit. The SQL test pins the due date to `item_facts` and the dry run to the
migration text.
