"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, CornerDownRight } from "lucide-react";
import { PLAN_HEALTH } from "@/components/planning/health";
import { PaceBar, PaceLegend } from "@/components/planning/PaceBar";
import { PersonAvatar } from "@/components/planning/PersonAvatar";
import { Kicker } from "@/components/ui/kicker";
import { cn } from "@/lib/utils";
import { dueText, formatDay, paceText, plural } from "@/lib/planning/pace";
import { goalReadout, statusDisagrees } from "@/lib/goals/view";
import type { GoalNode } from "@/lib/goals/types";
import { GoalStatusPill } from "./GoalStatusPill";

// Container queries, not viewport ones: the sidebar and the dock both take
// width away from this list.
const COLUMNS =
  "@4xl:grid-cols-[1.25rem_minmax(0,1fr)_12rem_9rem_6.5rem_1.5rem]";

type RowContext = {
  today: string;
  /** Ids that match the filters; null when nothing is filtered. */
  hit: Set<string> | null;
  closed: Set<string>;
  toggle: (id: string) => void;
  onOpen: (id: string) => void;
  linkCount: (id: string) => number;
  whole: Map<string, GoalNode>;
  orgNames: Record<string, string> | null;
};

function GoalRow({
  goal,
  depth,
  ctx,
}: {
  goal: GoalNode;
  depth: number;
  ctx: RowContext;
}) {
  const { today, hit, closed } = ctx;
  // While filtering, everything that matched is shown: a match hidden inside a
  // folded parent would read as "no result".
  const canFold = goal.children.length > 0 && hit === null;
  const open = hit !== null || !closed.has(goal.id);
  const dimmed = hit !== null && !hit.has(goal.id);
  const done = goal.status === "done";
  const late = !done && goal.dueDate !== null && goal.dueDate < today;
  const detail = [
    ctx.orgNames && depth === 0 ? ctx.orgNames[goal.orgId] : null,
    // From the whole goal: filtering removes sub-goals from the row, not from
    // the average they feed.
    goalReadout(ctx.whole.get(goal.id) ?? goal, ctx.linkCount(goal.id)),
    canFold && !open
      ? `${plural(goal.children.length, "sub-goal")} hidden`
      : null,
  ].filter(Boolean);
  return (
    <>
      <div
        data-testid={`goal-row-${goal.id}`}
        data-dimmed={dimmed || undefined}
        className={cn(
          "hover:bg-state-hover focus-within:bg-state-hover relative grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 pr-4 transition-colors",
          COLUMNS,
          depth === 0 ? "py-3.5" : "border-t py-2.5",
          dimmed && "opacity-60",
        )}
        style={{ paddingLeft: 16 + depth * 20 }}
      >
        {canFold ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} sub-goals of ${goal.name}`}
            onClick={() => ctx.toggle(goal.id)}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring relative z-10 -m-1 grid size-7 place-items-center rounded-sm transition-colors outline-none focus-visible:ring-2 pointer-coarse:-m-3 pointer-coarse:size-11"
          >
            {open ? (
              <ChevronDown className="size-4" aria-hidden />
            ) : (
              <ChevronRight className="size-4" aria-hidden />
            )}
          </button>
        ) : depth > 0 ? (
          <CornerDownRight
            aria-hidden
            className="text-muted-foreground size-3.5 opacity-60"
          />
        ) : (
          <span />
        )}
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => ctx.onOpen(goal.id)}
            className={cn(
              "focus-visible:ring-ring block max-w-full rounded-sm text-left leading-snug break-words outline-none after:absolute after:inset-0 focus-visible:ring-2",
              depth === 0 ? "text-[0.9375rem] font-semibold" : "text-sm",
            )}
          >
            {goal.name}
          </button>
          <p className="text-muted-foreground truncate text-xs">
            {detail.join(" · ")}
          </p>
        </div>
        <PersonAvatar
          person={goal.owner}
          className="justify-self-end @4xl:order-last"
        />
        <div className="col-start-2 col-end-4 @4xl:col-auto">
          <div className="flex items-center gap-2.5">
            <PaceBar
              progress={goal.progress}
              start={goal.startDate}
              end={goal.dueDate}
              today={today}
            />
            <span className="w-9 shrink-0 text-right text-xs font-medium tabular-nums">
              {goal.progress === null
                ? ""
                : `${Math.round(goal.progress * 100)}%`}
            </span>
          </div>
          <p className="text-muted-foreground text-xs">
            {paceText({
              progress: goal.progress,
              start: goal.startDate,
              end: goal.dueDate,
              today,
            })}
          </p>
        </div>
        <div className="col-start-2 flex flex-wrap items-center gap-1 @4xl:col-auto">
          <GoalStatusPill status={goal.status} />
          {statusDisagrees(goal) && goal.autoHealth ? (
            <span className="text-muted-foreground text-2xs w-full">
              Pace says {PLAN_HEALTH[goal.autoHealth].label.toLowerCase()}
            </span>
          ) : null}
        </div>
        <div className="text-right @4xl:text-left">
          <p
            className={cn(
              "text-xs font-medium tabular-nums",
              !goal.dueDate && "text-muted-foreground",
            )}
          >
            {goal.dueDate ? formatDay(goal.dueDate, today) : "No due date"}
          </p>
          {goal.dueDate && !done ? (
            <p
              className={cn(
                "text-xs",
                late ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {dueText(goal.dueDate, today)}
            </p>
          ) : null}
        </div>
      </div>
      {open
        ? goal.children.map((c) => (
            <GoalRow key={c.id} goal={c} depth={depth + 1} ctx={ctx} />
          ))
        : null}
    </>
  );
}

/** One card per top-level goal, with its sub-goals inside it. */
export function GoalList({
  tree,
  today,
  hit,
  onOpen,
  linkCount,
  whole,
  orgNames,
}: {
  /** Already sorted, and pruned to matches and their parents. */
  tree: GoalNode[];
  today: string;
  hit: Set<string> | null;
  onOpen: (id: string) => void;
  linkCount: (id: string) => number;
  /** Every goal by id, with all its sub-goals. */
  whole: Map<string, GoalNode>;
  /** Names by id, only when the goals come from more than one organisation. */
  orgNames: Record<string, string> | null;
}) {
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const ctx = {
    today,
    hit,
    closed,
    toggle,
    onOpen,
    linkCount,
    whole,
    orgNames,
  };
  return (
    <div className="@container">
      <div
        aria-hidden
        className={cn("mb-1.5 hidden gap-x-3 px-4 @4xl:grid", COLUMNS)}
      >
        <span />
        <Kicker size="xs">Goal</Kicker>
        <Kicker size="xs">Progress and pace</Kicker>
        <Kicker size="xs">Status</Kicker>
        <Kicker size="xs">Due</Kicker>
        <span />
      </div>
      <ul className="flex flex-col gap-2.5">
        {tree.map((g) => (
          <li
            key={g.id}
            className="bg-surface hover:border-border-hover overflow-hidden rounded-lg border transition-colors"
          >
            <GoalRow goal={g} depth={0} ctx={ctx} />
          </li>
        ))}
      </ul>
      <PaceLegend className="mt-3" />
    </div>
  );
}
