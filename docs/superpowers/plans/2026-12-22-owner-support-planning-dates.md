# Owner, support and planning dates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every surface reads one Owner, Support, Start and Due column per board.

**Architecture:** A new view, `public.board_work_columns`, resolves owner, support and start per board (configured column, else a name guess). The SQL readers join it. `resolveWorkRule` in `src/lib/boards/work-guess.ts` is its TypeScript twin, pinned by a parity test.

**Tech Stack:** Next.js 16, Supabase Postgres, React Query, Vitest.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-22-owner-support-planning-dates-design.md`.
- Ties go to `created_at`, then `id`, never position (owner, support, start and due).
- RPC names and arguments stay compatible with the deployed app. New return columns go last.
- Mint the migration with `scripts/new-migration.sh owner_support_planning_columns`. Apply only through the supabase-dev MCP, after the dry run matches the spec.
- Never hand-edit `src/types/database.types.ts`.
- Opening the Work tracking window or changing a select makes 0 requests.
- Execution is inline in one worktree. Commit by path.

## Execution DAG

- Batch 1: Task 1 (SQL), Task 2 (header label). Independent.
- Batch 2: Task 3 (types and TypeScript twin), after Task 1.
- Batch 3: Task 4 (window), Task 5 (My Work), Task 6 (other TypeScript readers), after Task 3. Independent of each other.
- Batch 4: Task 7 (gates, browser run, review).
- Critical path: 1, 3, 4, 7.

---

### Task 1: Role columns and SQL readers

**Files:**

- Create: `supabase/migrations/<minted>_owner_support_planning_columns.sql`
- Create: `scripts/sql/verify-work-roles.sql`, `src/lib/boards/work-roles.sql.test.ts`
- Modify: `src/lib/boards/work-guess.ts` (`WORK_GUESS_SQL` patterns), `src/lib/boards/work-guess.test.ts` (due tie-break expression)

**Interfaces:**

- Produces: `boards.work_owner_column_id`, `work_support_column_id`, `work_start_column_id`; view `board_work_columns(board_id, org_id, owner_column_id, support_column_id, start_column_id)`; `items_with_role(p_user uuid) returns table(item_id uuid, is_owner boolean)`; `get_my_open_work_v2`, the old function plus a trailing `role text` (`owner` or `supporting`).
- Produces: `WORK_GUESS_SQL.ownerName`, `.supportName`, `.beginName`.

- [ ] **Step 1: Failing text tests.** `work-roles.sql.test.ts` asserts that the latest `board_work_columns` contains the three exact ORDER BY expressions built from `WORK_GUESS_SQL`; that `_work_item_flags`, `items_with_role` and `workload_rollup` read the view; and that none of them contains `position`.
- [ ] **Step 2:** `pnpm vitest run src/lib/boards/work-roles.sql.test.ts`. Expected: FAIL, no view found.
- [ ] **Step 3: Write the migration.** The view:

```sql
create view public.board_work_columns with (security_invoker = true) as
select b.id as board_id, b.org_id,
       oc.id as owner_column_id, su.id as support_column_id, st.id as start_column_id
from public.boards b
left join lateral (
  select c.id from public.columns c
  where c.board_id = b.id and c.kind = 'people'
    and (c.id = b.work_owner_column_id
      or (b.work_owner_column_id is null
          and c.id is distinct from b.work_support_column_id
          and c.name !~* '<supportName>'))
  order by coalesce(c.name ~* '<ownerName>', false) desc, c.created_at asc, c.id asc
  limit 1
) oc on true
left join lateral (
  select c.id from public.columns c
  where c.board_id = b.id and c.kind = 'people'
    and (c.id = b.work_support_column_id
      or (b.work_support_column_id is null
          and c.id is distinct from oc.id
          and c.name ~* '<supportName>'))
  order by c.created_at asc, c.id asc
  limit 1
) su on true
left join lateral (
  select c.id from public.columns c
  where c.board_id = b.id and c.kind = 'date'
    and (c.id = b.work_start_column_id
      or (b.work_start_column_id is null
          and c.id is distinct from b.work_due_column_id
          and c.name ~* '<beginName>'))
  order by c.created_at asc, c.id asc
  limit 1
) st on true
where b.archived_at is null;
```

Readers: `item_facts` (due ties by `created_at`), `items_with_role`, `get_my_open_work_v2` (new; owned first, before the limit), `get_focus_today_v2` (`mine_ids` = owned items), `_work_item_flags` (owner column), `workload_rollup` (owner column; start to due; ignore the start column when it is also the due column).

- [ ] **Step 4: Behaviour script.** `verify-work-roles.sql` is one `begin; ... rollback;` batch with the acceptance case: owner and support people on one item, columns reordered, a third unnamed People column, start after due, missing due, and an explicit setting.
- [ ] **Step 5: Dry run on DEV** in a transaction that always raises, reporting before and after counts. Compare with the spec's Rollout section. Stop and ask if they differ.
- [ ] **Step 6:** Run the text tests, expected PASS. Apply through the MCP, reconcile the version, run `pnpm db:ledger-check`, commit.

### Task 2: Created by

**Files:** `src/components/boards/item-panel/ItemPanel.tsx:221`, `ItemPanel.test.tsx:178`

- [ ] Change the test to expect `CREATED BY` and no `OWNER`; run, expect FAIL; change the label; run, expect PASS; commit.

### Task 3: Types and TypeScript twin

**Files:** `src/types/database.types.ts` (generated), `src/lib/boards/work-guess.ts`, `work-guess.test.ts`

**Interfaces:**

- Produces: `guessOwnerColumn(columns, exclude?)`, `guessSupportColumn(columns, exclude?)`, `guessStartColumn(columns, exclude?)`; `WorkRule<T>` gains `ownerColumn`, `supportColumn`, `startColumn`; `WorkTrackingSettings` gains the three `work_*` keys.

- [ ] Failing tests: each guess by name, support never becoming owner, no support or start without a matching name, reversed positions giving the same answer, configured and stale ids, owner and support never equal.
- [ ] Implement, run, regenerate types with the MCP plus prettier, `pnpm typecheck`, commit.

### Task 4: Work tracking window

**Files:** `WorkTrackingDialog.tsx`, `BoardHeader.tsx`, `src/lib/boards/actions/work-settings.ts`, `src/lib/boards/mutations/board.ts`, their tests; create `src/lib/boards/work-preview.ts` and test.

**Interfaces:**

- Produces: `previewWorkRoles({ items, cellValues, rule }): { total, owned, supportOnly, startAfterDue }`; `updateBoardWorkSettings` input gains `ownerColumnId`, `supportColumnId`, `startColumnId` (all `string | null`).

- [ ] Failing tests: preview counts; selects show `Automatic (name)`; the choose prompt when two unnamed People columns tie; save payload; server refusal for wrong board, wrong kind, owner equal to support, start equal to due.
- [ ] Implement, run, commit.

### Task 5: My Work

**Files:** `src/lib/my-work/bucket.ts`, `queries.ts`, `src/lib/mcp/tools/get-my-work.ts`, their tests.

**Interfaces:**

- Produces: `MyWorkItem.role: "owner" | "supporting"`; bucket `supporting`, label `Supporting`, always last.

- [ ] Failing tests: an overdue supporting item lands in Supporting and not in Overdue; the group is last; the query maps `role`. Implement, run, commit.

### Task 6: Other TypeScript readers

**Files:** `src/lib/boards/intelligence/signals.ts`, `src/lib/ai/write/resolve.ts`, `src/lib/ai/board-intelligence/rule-draft.ts` and the place that builds `RuleBoardMeta`, their tests.

- [ ] Failing tests with Support placed before Owner and Start before Due: overload counts owners only; assistant writes go to Owner and Due; rule drafts use Due and Owner. Implement with `resolveWorkRule`, run, commit.

### Task 7: Verify and finish

- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- [ ] Browser run against a local production build: header, window, My Work, Workload.
- [ ] Whole-branch review with superpowers:requesting-code-review; fix findings.
- [ ] ADR in `vault/decisions/`, session note with "How to test", then `scripts/finish-task.sh`.
