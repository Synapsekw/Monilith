# Portfolios Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Turn Portfolios into an index of cards and a three-tab page that say which boards need someone, and let editors correct everything in place.

**Architecture:** One internal SQL function holds the counting rule; the page rollup, the index value and the overdue list all read it. Pure view rules live in `src/lib/portfolios/view.ts`. Client views keep tab, sort, search and the open board in the URL through the History API, so none of them costs a request.

**Tech Stack:** Next.js 16 App Router, Supabase (RLS, plpgsql), TanStack Query for the overdue pages, Tailwind v4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-goals-portfolios-my-work-design.md`, section 3.

## Global Constraints

- The counting rule does not change: top-level, unarchived items on boards the reader can open; done from the placement's own mapping.
- Only the creator or an organisation owner or admin edits (existing RLS). Others see no edit controls, and a refused write says so.
- Every read is bounded: 200 portfolios, 200 boards each, 100 overdue items per call, 50 boards per add.
- The product is never called "Pulse" in visible copy. 44px touch targets, WCAG AA, both themes.
- The migration is applied to the live database only after the owner approves it.

## Performance budget

| Moment                                       | Requests                                                           |
| -------------------------------------------- | ------------------------------------------------------------------ |
| Index first paint                            | list and packed rollup in parallel, then cached members            |
| Page first paint                             | portfolio, placements, rollup and edit right in parallel, as today |
| Tab, sort, search, opening a board panel     | 0                                                                  |
| Overdue list                                 | 1 per page of 50, on the click                                     |
| Saved field, add, remove, undo, done mapping | 1 Server Action, which revalidates `/portfolios` and the page      |
| "What counts as done"                        | 1 read of that board's status columns, when the section is opened  |

## Execution DAG

- Task 1 (SQL) depends on nothing. Task 2 (view rules) depends on nothing.
- Task 3 (queries, actions) depends on 1.
- Task 4 (index) depends on 2 and 3. Task 5 (page, tabs) depends on 2 and 3. Task 6 (panel, add boards) depends on 3.
- Task 7 (apply, types, gates, browser) depends on all, and on the owner's approval.

Batches: {1, 2}, {3}, {4, 5, 6}, {7}. Critical path: 1, 3, 5, 7. Tasks 4 to 6 share one folder and
small files, so one agent runs them in order.

---

### Task 1: One counting rule, index value, overdue list

**Files:** `supabase/migrations/20261222184720_portfolio_index_and_overdue_list.sql`, `scripts/sql/dry-run-portfolio-index.sql`, test `src/lib/portfolios/portfolio-index.sql.test.ts`.

**Produces:** `portfolios_rollup_packed(p_today)` → `[{ portfolio_id, can_edit, boards: [...] }]`; `portfolio_overdue_items(p_portfolio_id, p_today, p_limit, p_offset)` → `{ total, rows }`; `portfolio_rollup` unchanged for callers.

- [ ] The test pins: the dry run holds a verbatim copy of the migration; the public functions all read `_portfolio_item_flags`; every new function is revoked from `public` and `anon`.
- [ ] Dry run on DEV reports `ok: true` (parity, equal totals, no repeats, permissions).

### Task 2: View rules

**Files:** `src/lib/portfolios/view.ts`, `view.test.ts`, `fixtures.ts`.

**Produces:**

```ts
type BoardHealth = PlanHealth | null;
boardProgress(row): number | null;          // done / total, null without a done mapping or items
boardHealth(row): BoardHealth;              // hand-set, else "done" when complete, else automatic
healthDiffers(row): boolean;                // hand-set and pace says otherwise
pastEnd(row, today): boolean;
summarize(rows): PortfolioTotals;           // progress counts mapped boards only
totalsAcross(portfolios, today): IndexTotals; // a shared board once, with its worse health
sortBoards(rows, key); sortPortfolios(list, key); searchPortfolios(list, q); worstBoard(rows);
```

- [ ] Tests: complete board reads done, override wins, shared board counted once with the worse health and the larger overdue number, budgets add per placement, unmapped boards left out of the percentage, sort ties by name.

### Task 3: Queries and actions

**Files:** `queries.ts`, `queries-cached.ts` (`ReadableBoard.orgId`), `core.ts`, `actions.ts`, `src/lib/validations/portfolios.ts`, tests beside them.

**Produces:** `getPortfolioIndex()`; `getPortfolioRows()` with `canEdit`; actions `createPortfolio({ name, description?, boardIds? })`, `updatePortfolio`, `deletePortfolio`, `addBoardsToPortfolio({ portfolioId, boardIds })` returning `{ added, failed: [{ boardId, error }] }`, `restorePortfolioBoard`, `updatePortfolioPlacement` with the done mapping, `getPortfolioOverdueItems`.

- [ ] A write RLS hides returns "You cannot change this portfolio…", never a silent success.
- [ ] Adding starts from the board's own Work tracking rule (`resolveWorkRule`), refuses boards outside the portfolio's organisation, and names what failed.

### Task 4: Index

**Files:** `src/components/portfolios/{PortfoliosView,PortfoliosSummary,PortfolioCard,PortfolioMenu,NewPortfolioDialog,EditPortfolioDialog,DeletePortfolioDialog,BoardPicker,PortfoliosSkeleton}.tsx`, `src/app/(app)/portfolios/{page,loading}.tsx`, tests.

- [ ] Tests: empty state; two portfolios hide cards and search; three show them; search by board name; sort; organisation name only with several; no menu without edit rights; delete asks first and says boards stay.

### Task 5: Page with tabs

**Files:** `src/components/portfolios/{PortfolioView,PortfolioSummary,PortfolioOverdue,PortfolioOverview,PortfolioBoards,PortfolioSkeleton,HealthPill}.tsx`, `src/app/(app)/portfolios/[portfolioId]/{page,loading}.tsx`, tests. Removes `PortfolioGrid`, `PortfolioGridSkeleton`, `ProgressBar`.

- [ ] Tests: tabs by keyboard and URL; sorting makes no request; overdue opens, pages and shows an error with Retry; a board the reader cannot open is named as such and has no link.

### Task 6: Board panel and adding boards

**Files:** `src/components/portfolios/{BoardPanel,BoardEditor,BoardDoneRule,AddBoardsDialog}.tsx`, tests. Removes `EditPlacementPopover`, `AddBoardDialog`.

- [ ] Tests: each field saves only when changed and shows its own error; view-only panel has no inputs; remove offers Undo, which restores every field; partial add names what was not added.

### Task 7: Apply and verify

- [ ] Owner's approval, `supabase db push` dry run then push, `pnpm db:ledger-check`, regenerated types.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`; every state in a browser at 1440 and 390 px, dark and light.
