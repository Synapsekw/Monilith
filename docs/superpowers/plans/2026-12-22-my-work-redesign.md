# My Work Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let people find, filter and update everything assigned to them from one list, with no cap and no silent cut.

**Architecture:** One SQL function searches, filters, groups, counts and then cuts the page. The page renders its first 100 rows on the server; a client list keeps filters in the URL and reads further pages through one Server Action. Row edits go through the existing cell-write path and return what Undo needs.

**Tech Stack:** Next.js 16 App Router, Supabase (RLS, plpgsql), TanStack Query, Tailwind v4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-goals-portfolios-my-work-design.md`, section 4.

## Global Constraints

- The Today block looks and behaves as before.
- Every open item assigned to the person counts, sub-items included. Supporting is always the last group, and the date chips count owned items only.
- Filtering and counting happen in the query, before the page is cut. 100 rows a call.
- No edit controls on a board the person can only view. The database refuses such a write anyway.
- The product is never called "Pulse" in visible copy. 44px touch targets, WCAG AA, both themes.
- The migration is applied to the live database only after the owner approves it.

## Performance budget

| Moment                                        | Requests                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| First paint                                   | as today, with the list read replaced by the first page                                                             |
| Collapse a group, "Show more" in Today        | 0                                                                                                                   |
| Search (after 250 ms), chip, filter, grouping | 1; old rows stay on screen                                                                                          |
| Next 100 rows                                 | 1                                                                                                                   |
| Row edit or Undo                              | 1 Server Action, whose answer carries the fresh page. If more than 100 rows were loaded, those pages are read again |

## Execution DAG

- Task 1 (SQL) and Task 2 (row writes with Undo) depend on nothing.
- Task 3 (view, query, actions) depends on 1 and 2.
- Task 4 (list) depends on 3. Task 5 (apply, types, gates, browser) depends on all, and on the owner's approval.

Batches: {1, 2}, {3}, {4}, {5}. Critical path: 1, 3, 4, 5.

---

### Task 1: One page of my work

**Files:** `supabase/migrations/20261222190633_my_work_page.sql`, `scripts/sql/dry-run-my-work-page.sql`, test `src/lib/my-work/my-work-page.sql.test.ts`.

**Produces:** `get_my_work_page(p_org_id, p_today, p_week_end, p_search, p_due, p_board, p_status, p_group, p_limit, p_offset)` returning one jsonb value: `rows, total, groups, counts, boards, board_choices, status_choices, open_total, sub_total, next_due`.

- [ ] The test pins: verbatim dry run, shared rules under the caller's access, the page cut after filtering in an order ending in the item id.
- [ ] The dry run reports `ok: true` for the ten busiest people: same items as `get_my_open_work_v2`, group totals add up, pages of 7 neither repeat nor skip, outsiders see nothing.

### Task 2: Row writes that can be undone

**Files:** `src/lib/focus/row-actions-core.ts` and its test.

**Produces:** `CellUndo = { itemId, columnId, previous: Json | null, written: Json | null }`, returned by `markItemDoneCore`, `setItemStatusCore` and `setItemDueDateCore` (which now accepts `null` to clear), and `undoCellCore`, which refuses when the cell no longer holds `written`.

- [ ] Tests: previous value captured, clearing, a status that is not on the board refused, stale Undo refused, Undo of a first value clears the cell.

### Task 3: View, query and actions

**Files:** `src/lib/my-work/view.ts`, `queries.ts`, `actions.ts`, tests beside each.

**Produces:** `parseWorkView(get)`, `workViewParams(view)`, `parseWorkPage(json)`, `getMyWorkPageCore(supabase, args)`, actions `loadMyWork`, `markMyWorkDone`, `setMyWorkStatus`, `setMyWorkDueDate`, `undoMyWorkChange`.

- [ ] Tests: hostile URL values fall back, a failed read is `null` and not an empty list, Zod refusals, no edit access.

### Task 4: The list

**Files:** `src/components/my-work/AllMyWork.tsx`, `WorkFilters.tsx`, `WorkRow.tsx`, `RowControls.tsx` (moved out of `TodayFocus.tsx`), `MyWorkSkeleton.tsx`, the page. Removes `MyWorkList.tsx`.

- [ ] Tests: counts and groups, chips and filters write the URL and read once, sub-item names its parent, view-only rows, done with Undo, refused write puts the row back, failed list with Try again, "nothing assigned" and "nothing matches" are different.

### Task 5: Live database and checks

- [ ] After the owner's approval: apply both migrations, `pnpm db:ledger-check`, regenerate types, all four gates, then the real screens in a browser.
