# Owner, support and planning dates

**Status:** approved by the owner on 2026-12-22, including applying the migration to the live DEV
database once the dry run matches this document.

## Problem

Each surface picks People and date columns its own way:

| Surface                             | People                                | Dates                           |
| ----------------------------------- | ------------------------------------- | ------------------------------- |
| Item header                         | shows the **creator**, labelled OWNER | none                            |
| My Work, Today                      | anyone in any People column           | the shared due rule             |
| Folder health, board health, digest | first People column by position       | the shared due rule             |
| Workload                            | one People cell, picked arbitrarily   | first date column by position   |
| Board Intelligence (overload)       | everyone in every People column       | the shared due rule             |
| Assistant writes and rule drafts    | name hint, or first by position       | name hint, or first by position |

Live data on 2026-12-22 (DEV database, read-only queries):

- 11 boards have both an Owner and a Support People column.
- 272 items have both an owner and a support person, so Workload may plan either one. 8 items have
  a support person only.
- 2,356 items have both a start and a due date, in separate columns. On most of these boards Start
  is the first date column, so Workload plans the whole task on its start day.
- No item has a time estimate, so Workload uses the default hours per item for every one.
- The imported "Other owners" and "Other support" text holds about 77 distinct names. **None
  exactly matches a member's name.**

## Design

### 1. One role rule

`boards` gains three nullable columns beside the existing `work_*` settings:
`work_owner_column_id`, `work_support_column_id` and `work_start_column_id`. The due column already
exists. Null means automatic:

- **Owner:** a People column named like owner, assignee, assigned, responsible, lead or rep; else
  the oldest People column not named like support.
- **Support:** only a People column named like support, supporting, contributor or helper. Otherwise
  none.
- **Start:** only a date column named like start, begin or kickoff, and never the due column.
  Otherwise none.

Ties go to the oldest column (`created_at`, then `id`), never to position, so reordering columns
cannot change a role. The due guess gets the same tie-break. No live board has two equally ranked
due candidates today, so no due date moves. Deleting a configured column clears the setting
(foreign key, on delete set null), so the board returns to automatic, as due and status do today. Owner and support cannot be the same column, nor can
start and due.

The rule lives once in SQL, in one view (`board_work_columns`) that the readers join, with one TypeScript twin in
`src/lib/boards/work-guess.ts`. A parity test pins them together, as for the due rule (decision-46).

### 2. What each surface does

- **Item header:** the chip reads CREATED BY.
- **My Work:** items the person owns stay in the due-date groups. Items where they appear only in
  another People column move to a **Supporting** group at the end. The role is computed in SQL and
  owned items sort first, before the 500-row limit.
- **Today (second migration, after the release):** due, overdue and blocking reasons apply to owned items only. A supporter still sees an
  item in Today when it has unread mentions or updates for them.
- **Folder health, board health, digest:** use the owner column. An item with only a support person
  counts as having no owner.
- **Workload:** planned hours go to owners, spread from start to due. A missing start falls back to
  the due date, a missing due date falls back to the start, and a start after the due date is ignored. Supporters get no planned hours, because
  the app has nowhere to allocate hours to one person on an item. Time they log still counts.
- **Board Intelligence:** overload counts owned items.
- **Assistant writes and rule drafts:** use the same owner and due columns.

- **Automation recipes:** recipes that mention the owner or due date open with the board's owner and
  due columns filled in. Saved automations do not change.

Person filters, `query_items` assignee filters, saved automations and Gantt settings keep their current
meaning, because there the user names the column or asks for any assignment.

### 3. Work tracking window

Adds Owner, Support and Start selects beside Due, each with "Automatic (column name)". Above Save, a
preview from the already loaded board says how many items have an owner, how many have only a
support person and will count as unowned, and how many have a start after their due date. A board
with several equally likely owner columns shows a prompt to choose. Nothing is written until Save.
The existing RLS edit rule decides who may save, and the Server Action checks that each column is on
the board and of the right kind.

### 4. Left out

- **Matching imported text names to accounts.** No name matches a member today, so the tool would
  have nothing to offer. Revisit when those people have accounts.
- Per-person hour allocation on an item.
- Any change to how overdue items or shared ownership are counted. An item with two owners still
  plans its full hours for each.

## Rollout

The live app reads the DEV database, so the migration changes live behaviour when it is applied,
before any release. Function signatures stay compatible with the deployed app; added return columns
are ignored by it. Before applying, a rolled-back dry run on DEV compares My Work, Today, folder
health and Workload before and after. Expected: folder and board health unchanged on current boards,
and Workload hours moving from the start day to the full span.

**Today ships separately (owner's decision, 2026-12-22).** The dry run showed that owners-only
reasons remove 229 reminders for 6 people (166 overdue), not the 8 first estimated here: two people
who mostly support others drop from 84 to 0 and from 77 to 1. So `20261222180153` leaves
`get_focus_today_v2` alone. Once the My Work "Supporting" group is live on `main`, a second
migration re-creates that function with one change, in the `mine_ids` CTE:

```sql
  mine_ids as materialized (
    select r.item_id
    from public.items_with_role((select m.uid from me m)) r
    where r.is_owner
  ),
```

That migration also adds a check to `verify-work-roles.sql` that a supporter gets no due reason, and
one to `work-roles.sql.test.ts` that the function reads `items_with_role`. Until then Today counts
anyone in a People column, as before.

**Shipped 2026-12-23** as `20261223140300_today_reminds_owners_only`, after the release (PR 163). The
repeated trial run gave the same 229 reminders for the same 6 people.

## Performance and data budget

First paint of every page keeps its current number of requests. Role columns are resolved once per
board, over the existing index on `columns.board_id`. Opening the Work tracking window and changing
a select makes 0 requests; Save makes one Server Action. No new unbounded read.

## Tests

- SQL/TypeScript parity table for owner, support, start and due guesses, including reordered,
  deleted and same-named columns.
- Acceptance: a coordinator creates an item, a lead owns it, an engineer supports it. Reordering
  changes no role. The lead gets the due reasons in Today. The engineer sees it under Supporting
  with no planned hours.
- Component tests for the header chip, the window and its preview, and the Supporting group.
- Server Action tests for wrong board, wrong kind, duplicate roles and no edit access.
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build`, then a run in the browser.

## Execution DAG

Independent units: (A) migration and SQL readers, (B) TypeScript twin, (C) header label.

- Batch 1: A, B, C. A and B share only the parity table fixed in this spec.
- Batch 2, after A and B: (D) window and Server Action, (E) My Work and Today, (F) Workload,
  Board Intelligence and assistant callers.
- Batch 3: (G) dry run, apply, regenerate types, full checks and whole-branch review.

Critical path: A, E, G.
