# Goals Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Goals table with the approved summary, list, timeline and detail panel.

**Architecture:** One client owner (`GoalsView`) over rows already loaded by the page. Pure rules live in `src/lib/planning/pace.ts` and `src/lib/goals/view.ts`; shared visuals in `src/components/planning/`. Tabs, filters, sort and the open goal are URL state written with `window.history`, so they cost no request.

**Tech Stack:** Next.js 16 App Router, React, Tailwind v4, Radix/shadcn, Zod, Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-goals-portfolios-my-work-design.md`, sections 1 and 2.

## Global Constraints

- Semantic tokens and existing primitives only. No chart library.
- 44px coarse touch targets, visible focus, status never by colour alone, dark and light.
- Visible copy never says "Pulse".
- In-page state makes 0 requests: `window.history`, never a router navigation.
- Existing pace rules do not change. No migration in this plan.
- `today` is passed from the server. Client components never read the clock for it.
- Stage by path. Every commit is authored by `Danijel Jovanovic <info@synapse-solutions.ai>`.

## Execution DAG

- Task 1 (rules) and Task 2 (shared visuals) depend on nothing.
- Task 3 (create and edit rules) depends on nothing.
- Task 4 (list, cards, timeline page) depends on 1 and 2.
- Task 5 (panel, create dialog) depends on 1, 2 and 3.
- Task 6 (integration, gates, browser) depends on all.

Batches: {1, 2, 3}, {4, 5}, {6}. Critical path: 1, 4, 6. The batches are small and share one folder, so
one agent runs them in order.

---

### Task 1: Pace wording and goal view rules

**Files:** create `src/lib/planning/pace.ts`, `src/lib/planning/url-state.ts`, `src/lib/goals/view.ts`, with tests `pace.test.ts` and `view.test.ts` beside them.

**Produces:**

```ts
// pace.ts
elapsedFraction(start: string | null, end: string | null, today: string): number | null;
paceText(i: { progress: number | null; start: string | null; end: string | null; today: string }): string;
dueText(iso: string | null, today: string): string;
formatDay(iso: string, today: string): string;
daysBetween(a: string, b: string): number;
plural(n: number, one: string, many?: string): string;
// url-state.ts
setUrlParams(patch: Record<string, string | null>, mode?: "push" | "replace"): void;
// goals/view.ts
type GoalQuick = "attention" | "due" | "review";
type GoalSort = "attention" | "due" | "progress" | "name";
type GoalFilters = { q: string; status: GoalStatus | "all"; owner: string; quick: GoalQuick | null };
flattenGoals(tree: GoalNode[]): GoalNode[];
statusDisagrees(g: GoalNode): boolean;
isDueSoon(g: GoalNode, today: string): boolean;
countDescendants(g: GoalNode): number;
goalReadout(g: GoalNode, linkedBoards: number): string;
sortGoals(tree: GoalNode[], sort: GoalSort): GoalNode[];
matchGoals(tree: GoalNode[], f: GoalFilters, today: string): Set<string>;
pruneGoals(tree: GoalNode[], hit: Set<string>): GoalNode[];
```

- [ ] Write the tests: boundaries at the start day, due day and day after; no dates; missing progress; complete; matching a grandchild keeps both ancestors; descendant count at three levels.
- [ ] Run `pnpm vitest run src/lib/planning src/lib/goals/view.test.ts` and see them fail on missing modules.
- [ ] Implement, rerun, see them pass.
- [ ] Commit `feat(goals): add pace wording and goal list rules`.

### Task 2: Shared visuals

**Files:** create in `src/components/planning/`: `PaceBar.tsx` (also `PaceLegend`), `HealthMixBar.tsx`, `PlanningTabs.tsx`, `FilterChip.tsx`, `PlanningTimeline.tsx`, `PersonAvatar.tsx`, `fields.tsx`; test `planning.test.tsx`. Modify `src/components/folders/charts/KpiCard.tsx` and its test.

**Consumes:** Task 1 `pace.ts`. **Produces:**

```tsx
<PaceBar progress start end today size?="sm" | "lg" />
<HealthMixBar mix={{ done, on_track, at_risk, off_track }} />
<PlanningTabs label tabs={[{ id, label, count? }]} value onChange panelId />
<FilterChip pressed onClick tone? count?>label</FilterChip>
<PlanningTimeline heading rows={TimelineRow[]} today onOpen={(id) => void} />
type TimelineRow = { id: string; name: string; sub: string; start: string | null; end: string | null; progress: number | null; health: PlanHealth | null; depth?: number };
type PlanHealth = "on_track" | "at_risk" | "off_track" | "done";
<PersonAvatar name={string | null} />
```

`KpiCard` gains `valueSuffix?: string`, `footer?: ReactNode`, and `action` accepts `{ label, pressed, onToggle }` beside `{ label, expanded, controls, onToggle }`.

- [ ] Write the tests: bar label and notch position; no notch without dates or when complete; arrow keys, Home and End in tabs; undated rows listed under the timeline; pressed card exposes `aria-pressed` and not `aria-expanded`.
- [ ] See them fail, implement, see them pass, and rerun `src/components/folders`.
- [ ] Commit `feat(ui): add shared planning visuals`.

### Task 3: Create and edit rules

**Files:** modify `src/lib/validations/goals.ts`; create `src/lib/validations/goals.test.ts`.

Both schemas refuse a due date before a start date and a target equal to the starting number, when the payload holds both values. Issues carry the paths `dueDate` and `targetValue`. The panel therefore sends both halves of a pair.

- [ ] Write the tests, see them fail, add the refinements, see them pass together with `src/lib/goals` and `src/lib/mcp/tools/manage-goal.test.ts`.
- [ ] Commit `feat(goals): refuse reversed dates and an unreachable target`.

### Task 4: Page, cards, filters, list, timeline

**Files:** rewrite `GoalsView.tsx`; create `GoalsSummary.tsx`, `GoalsFilters.tsx`, `GoalList.tsx`; delete `GoalTree.tsx` and its test; rewrite `GoalTreeSkeleton.tsx`; simplify `GoalStatusPill.tsx`; modify `src/app/(app)/goals/page.tsx`, `src/lib/goals/queries.ts` (`goalsToday()`), `src/app/scroll-containers.test.ts`; tests beside each.

**Consumes:** Tasks 1 and 2. **Produces:** `GoalsView({ tree, members, boards, links, today, currentUserId })`.

- [ ] Write the tests: empty; two goals hide cards and filters; the quick cards filter and clear; a matching child keeps its parent; filtered-empty clears; the tab writes `?view=timeline`; opening writes `?goal=`; the pace disagreement is shown in words.
- [ ] Also test: goals from two organisations name their organisation; goals from one do not. `GoalNode` gains `orgId`, and the page passes `orgNames: Record<string, string>`.
- [ ] See them fail, implement, see them pass.
- [ ] Commit `feat(goals): show progress, pace and due dates in the list`.

### Task 5: Detail panel and create dialog

**Files:** split `GoalDetailDrawer.tsx` into itself, `GoalEditor.tsx`, `GoalPaceBlock.tsx`, `GoalLinksEditor.tsx`, `DeleteGoalDialog.tsx`; rewrite `NewGoalDialog.tsx`; create `src/lib/goals/default-link.ts`; tests beside each.

**Consumes:** Tasks 1 to 3. **Produces:** `NewGoalDialog({ members, boards, currentUserId, today, parent?, onCreated? })`.

- [ ] Write the tests: unchanged blur sends nothing; date edit sends both dates; reversed dates stay local with an error; "Change to at risk" then Undo; delete names the descendant count and Cancel sends nothing; a failed delete stays open with the error; a number goal starts at its starting number; a linked board is attached after create.
- [ ] See them fail, implement, see them pass. The existing done-mapping and reconcile tests stay green.
- [ ] Commit `feat(goals): add pace, description and safe delete to the goal panel`.

### Task 6: Integration

- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- [ ] Whole-branch review against the spec; fix what it finds.
- [ ] Run the real components in a browser at 1440 and 375, dark and light. Create, edit and delete only a clearly named test goal.
- [ ] Session note with "How to test", then `scripts/finish-task.sh`.
