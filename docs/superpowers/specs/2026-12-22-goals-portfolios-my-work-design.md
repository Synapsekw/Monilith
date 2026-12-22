# Goals, Portfolios and My Work redesign

**Status:** the clickable prototype of all three screens, and the overdue rule below, were approved by
the owner on 2026-12-22. This document turns that prototype into a build. Prototype:
<https://claude.ai/artifact/5AumoBHia6ZPzx7YT89fWB> (private to the owner, made-up data).

## Problem

- **Goals** is a plain table. Due dates are stored but not listed, there is no summary, search or
  filter, a goal's description cannot be edited, a number goal always starts at 0, and Delete removes
  a goal and all its sub-goals with no confirmation.
- **Portfolios** opens on a list of names. Health and progress appear only after opening one, and a
  portfolio can be neither renamed nor deleted.
- **My Work** has a recent Today block that stays. The list under it has no search, filters or
  actions, shows a load error as "nothing assigned", and silently stops at 500 items.

## Rules that apply to all three

- **Overdue.** Portfolios count top-level items only. My Work counts every open item assigned to the
  person, sub-items included. Each screen says which it does.
- **Pace** is the existing rule and does not change: past the due date and not finished is off track;
  progress below the share of time elapsed is at risk (for boards, so is any overdue item); otherwise
  on track. `computeGoalHealth` and `computeAutoHealth` stay the source.
- **Pace bar**, the one new shared visual: the progress fill plus a notch where progress should be
  today, with the same fact in words ("12 points behind pace", "3 days past the due date", "On pace",
  "Complete", "No dates, so no pace").
- Goals and Portfolios keep their current UTC day and their current scope (every organisation the
  person belongs to). My Work keeps the member's own day and the active organisation.
- **Organisation name.** Goals and Portfolios list entries from every organisation the person belongs
  to. When the loaded entries come from more than one, each top-level goal and each portfolio card
  names its organisation. With one organisation nothing is added. This is not in the prototype.
- Monolith Keystone tokens and existing primitives. Dark and light, 44px touch targets, WCAG AA,
  reduced motion. The product is never called "Pulse" in visible copy.

## Design

### 1. Shared pieces (`src/components/planning/`, `src/lib/planning/`)

- `pace.ts`: `elapsedFraction`, `paceText`, `dueText`. Pure, takes `today` as an argument.
- `PaceBar`, `PaceLegend`, `HealthMixBar` with a text legend, `PlanningTimeline` (month grid, Today
  line, rows without dates listed under it), `PlanningTabs` (a real tablist with arrow keys),
  `FilterChip`.
- `KpiCard` gains an optional `pressed` action (a filter) beside today's `expanded` action (a list).
  Folder pages render exactly as before.

### 2. Goals

- **Tabs:** List and Timeline. The tab, search, filters, sort and open goal live in the URL.
- **KPI cards:** On track or done (with the mix bar), Needs attention, Due in 30 days, Status to
  review (the hand-set status differs from pace). The last three filter the list. With fewer than
  three goals, cards and filters are hidden.
- **List:** one card per top-level goal with its sub-goals inside, at any depth the data has. A
  matching sub-goal keeps its parent visible but dimmed. Columns: goal, progress and pace, status,
  due date, owner. Sort: worst first, due date, progress, name.
- **Detail panel:** pace block; "Change to at risk" when status and pace disagree, with Undo; name,
  status, owner, dates, measure (Started at, Now, Target, Unit), description, linked boards with the
  existing done mapping editor, sub-goals with a line on whether they affect this goal's progress.
- **Delete** asks first and names how many sub-goals go with it. The count covers all levels, because
  the database cascades through all of them.
- **New goal:** four measure choices, a starting number, and errors next to the field for a missing
  name, a target equal to the start, and a due date before the start. The date and target rules are
  also in the Zod schema, so the server refuses them too.

No migration: every column exists, and current RLS already governs each write.

### 3. Portfolios

- **Index:** a card per portfolio (percent done, pace, health mix, the worst board in one line,
  owners, options menu). With more than two portfolios: KPI cards (Boards on track, Overdue items,
  Past end date, Budget without a currency), search over portfolio and board names, and sort. A board
  in two portfolios counts once in the board and overdue totals, with its worse health; budgets add
  up per placement.
- **Detail tabs:** Overview (boards worst first, status notes, budget by board), Boards (sortable
  table, cards on a phone), Timeline. The Overdue card opens its list of items in place.
- **Board panel** replaces the edit popover: health (Automatic or set by hand), note, owner,
  priority, budget, Open board, Remove with Undo. It also holds **"What counts as done"**. This is
  not in the prototype: today that choice is made only while adding a board and can never be
  corrected.
- **Add boards** takes several at once. Each starts from the board's own Work tracking done rule, the
  same rule Today uses, and can be corrected in the panel. Partial failure names the boards that were
  not added.
- **Edit name and description**, and **Delete portfolio** with confirmation. Boards stay. Only the
  creator or an organisation owner or admin can edit (existing RLS); others see no edit controls.
- A finished board (100%, no hand-set health) reads "Done". This is display only.

**Migration `portfolio_index_and_overdue_list`:**

- `_portfolio_item_flags(p_portfolio_ids uuid[], p_today date)`, internal: one row per top-level,
  unarchived item on readable boards, with done and overdue. It holds the logic now inside
  `portfolio_rollup`, unchanged.
- `portfolio_rollup` reads from it, with the same signature and results.
- `portfolios_rollup_packed(p_today date)`: every visible portfolio's rows as one jsonb value, so the
  1,000-row API limit cannot cut it. Bounded by the existing 200 portfolios and 200 boards each.
- `portfolio_overdue_items(p_portfolio_id, p_today, p_limit, p_offset)`: the items behind the number,
  with the total, at most 100 per call. Card and list share one source, so they cannot disagree.

Each public function repeats the organisation and `can_read_board` checks and revokes execute from
`public` and `anon`. The later "one counting rule" work then has a single function to change.

### 4. My Work

Built last, after "Owner, support and planning dates" is in `develop`, because that change adds the
owner or supporter role and a Supporting group to this list.

- The Today block does not change.
- **All my work:** search (item or board name), due chips with counts, board and status filters,
  group by date, board or status, collapsible groups. Supporting stays the last group and gets its
  own chip; the due chips count owned items.
- **Rows:** mark done, change status, change or clear the due date, each with Undo. Boards the person
  can only view show no controls. A sub-item names its parent.
- **Counts:** "612 open items, including 40 sub-items"; "Showing 100 of 612"; 100 more per click. No
  500 cap.
- **Errors:** a failed list says so and offers Try again while Today stays on screen. "Nothing
  assigned" and "nothing matches" are separate messages.

**Migration `my_work_page`:** `get_my_work_page` (security invoker, over `item_facts` and
`items_assigned_to`) takes the organisation, day, week end, search, due chip, board, status, grouping,
limit and offset. It returns one jsonb value: rows, matching total, count per due chip, total per
group, board and status choices, open total and sub-item total. Filtering and counting happen in the
query, before the page is cut. Status filters by label, since each board has its own options.
`get_my_open_work` stays for the assistant and other API callers.

Undo restores the exact previous cell value, which each write returns. If the cell has changed again
since, Undo is refused and says so.

## Performance and data-fetching budget

| Screen     | First paint                                                  | 0 requests                                          | 1 request                                                          |
| ---------- | ------------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------ |
| Goals      | the same reads as today                                      | tabs, search, filters, sort, expand, opening a goal | each saved field, create, delete, link change                      |
| Portfolios | index: list and packed rollup, in parallel. Detail: as today | tabs, search, sort, opening a board panel           | overdue list per page, each saved field, add, remove, done mapping |
| My Work    | as today, with the list read replaced by the first page      | collapse, "Show more" in Today                      | filter, chip or grouping change, next 100, each row action         |

- In-page state uses `window.history`, never a router navigation.
- My Work filters do cost one request. The alternative, filtering loaded rows, gives wrong results
  beyond the first page. Search waits 250 ms; old rows stay visible while new ones load.
- Every read is bounded: 1,000 goals, 200 portfolios, 100 overdue items, 100 My Work rows. They use
  the existing indexes on `items.board_id`, `cell_values.item_id` and the `userIds` index. Both
  migrations are timed on DEV with `explain analyze` in a rolled-back transaction before applying.
- The timeline is plain CSS. No chart library is added to any first paint.

## Rollout

The live site reads the DEV database, so a migration is live once applied. Both only add functions,
except `portfolio_rollup`, whose results must match before and after for every existing portfolio in a
rolled-back dry run. Applied with the Supabase CLI under the committed version, then
`pnpm db:ledger-check` and regenerated types in the same change.

Three merges into `develop`: shared pieces with Goals, then Portfolios, then My Work. Each is usable
alone and ends with a "How to test" guide. Release to `main` stays with the owner.

## Tests

- Unit: pace and due wording at boundaries (start day, due day, past due, no dates, falling targets),
  goal filtering with dimmed parents, cascade count, portfolio totals with a shared board.
- Components: each screen's empty, few, filtered-empty, error and view-only states; keyboard use of
  tabs, cards and panels; delete confirmation; Undo; field errors.
- Server Actions: Zod refusals, no edit access, partial add, stale Undo.
- SQL: rollup parity; overdue list total equals the card; no rows across organisations or from
  unreadable boards; My Work page totals equal the sum of its groups, and pages neither repeat nor
  skip a row.
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build`, a whole-branch review, then a run of the
  real screens in a browser at desktop and phone width, dark and light.

## Left out

- Goal history, trends and check-ins: nothing is stored to draw them from.
- A currency for budgets: the field is a bare number.
- Changing the due or done rule for Portfolios (separate step), and Workload or Folders.
- Saved views and bulk actions in My Work.

## Independent units and order

- **S** shared pieces: no dependencies.
- **G** Goals: needs S, and "goals and portfolios take an organisation" in `develop`.
- **P1** Portfolios migration and queries: needs the same merge. **P2** Portfolios screens: needs S
  and P1.
- **M1** My Work migration and queries: needs "Owner, support and planning dates" in `develop`.
  **M2** My Work list: needs S and M1.

S and P1 can run together, then G and P2. M1 and M2 come last. Critical path: S, P2, M2. Each merge
gets its own plan with a task-level Execution DAG.
