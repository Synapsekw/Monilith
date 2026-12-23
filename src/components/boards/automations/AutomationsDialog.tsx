"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Plus, Sparkles, Trash2, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kicker } from "@/components/ui/kicker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { showMutationError } from "@/lib/ui/mutation-toast";
import { OPERATOR_LABEL } from "@/lib/dashboards/filter-meta";
import type { ListFilter } from "@/lib/validations/dashboards";
import type { CacheColumn } from "@/lib/boards/cache";
import type { BoardWorkSettings } from "@/lib/boards/overdue";
import type { ColumnOption } from "@/lib/validations/boards";
import type {
  AutomationAction,
  AutomationTrigger,
} from "@/lib/validations/automations";
import type { Automation } from "@/lib/boards/queries";
import {
  createAutomation,
  deleteAutomation,
  getAutomations,
  getBoardAdminStatus,
  updateAutomation,
} from "@/lib/boards/automation-actions";
import { generateAutomationDraft } from "@/lib/ai/automation-gen-actions";
import {
  AutomationBuilder,
  columnOptions,
  type BuilderGroup,
  type BuilderMember,
} from "@/components/boards/automations/AutomationBuilder";
import { RecentRuns } from "./RecentRuns";
import {
  recipeNotifyOwner,
  recipeRoleColumns,
  recipeSetOption,
  recipeItemCreatedSetOption,
  recipePersonAssignedNotify,
  recipeDateReachedSetOption,
  recipeDueSoonNotifyOwner,
  recipeStatusChangedWebhook,
  recipeCompletedSetsPercent,
  recipePercentSetsCompleted,
  type Draft,
} from "@/components/boards/automations/recipes";
import { assertOnline } from "@/lib/offline/online-status";
import { guessCompletedOption } from "@/lib/boards/work-guess";
import { SkeletonRows } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

function automationsKey(boardId: string) {
  return ["automations", boardId] as const;
}

/** Resolve a column name (falls back to a generic label). */
function colName(columns: CacheColumn[], id: string): string {
  return columns.find((c) => c.id === id)?.name ?? "a column";
}

/** Resolve an option label within a column's settings. */
function optName(
  columns: CacheColumn[],
  columnId: string,
  optionId: string,
): string {
  const col = columns.find((c) => c.id === columnId);
  const opts: ColumnOption[] = col ? columnOptions(col) : [];
  return opts.find((o) => o.id === optionId)?.label ?? optionId;
}

function memberName(members: BuilderMember[], userId: string): string {
  const m = members.find((x) => x.userId === userId);
  return m?.fullName ?? m?.email ?? "someone";
}

/** Resolve a group name (falls back to a generic label). */
function groupName(groups: BuilderGroup[], id: string): string {
  return groups.find((g) => g.id === id)?.name ?? "a group";
}

function condClause(
  condition: ListFilter | null,
  columns: CacheColumn[],
): string {
  if (!condition?.conditions?.length) return "";
  const parts = condition.conditions.map((c) => {
    const name = colName(columns, c.columnId);
    const op = OPERATOR_LABEL[c.operator] ?? c.operator;
    // optName resolves option labels for status columns; for text/number/date it
    // falls back to the raw value, which is what we want.
    const val =
      c.value == null || `${c.value}` === ""
        ? ""
        : ` ${optName(columns, c.columnId, String(c.value))}`;
    return `${name} ${op}${val}`;
  });
  const joiner = condition.combinator === "or" ? " or " : " and ";
  return ` if ${parts.join(joiner)}`;
}

/** One-line, human-readable summary of an automation rule. */
function summarize(
  rule: Automation,
  columns: CacheColumn[],
  members: BuilderMember[],
  groups: BuilderGroup[],
): string {
  const trigger = rule.trigger as unknown as AutomationTrigger;
  const actions = rule.actions as unknown as AutomationAction[];
  const condition = rule.condition as unknown as ListFilter | null;

  let when: string;
  if (trigger.type === "item_created") {
    when = "When an item is created";
  } else if (trigger.type === "person_assigned") {
    when = `When someone is assigned in ${colName(columns, trigger.columnId)}`;
  } else if (trigger.type === "date_reached") {
    const col = colName(columns, trigger.columnId);
    const n = Math.abs(trigger.offsetDays);
    when =
      trigger.offsetDays === 0
        ? `When ${col} is reached`
        : trigger.offsetDays < 0
          ? `When ${col} is in ${n} day${n === 1 ? "" : "s"}`
          : `When ${col} is ${n} day${n === 1 ? "" : "s"} overdue`;
  } else if (trigger.type === "percent_reached") {
    when = `When ${colName(columns, trigger.columnId)} reaches ${trigger.percent}%`;
  } else {
    when =
      trigger.toOptionId == null
        ? `When ${colName(columns, trigger.columnId)} changes`
        : `When ${colName(columns, trigger.columnId)} changes to ${optName(
            columns,
            trigger.columnId,
            trigger.toOptionId,
          )}`;
  }

  const thens = actions.map((a) => {
    if (a.type === "notify") {
      return a.recipient.kind === "owner"
        ? `notify the owner (${colName(columns, a.recipient.peopleColumnId)})`
        : `notify ${memberName(members, a.recipient.userId)}`;
    }
    if (a.type === "call_webhook") {
      return "call a webhook";
    }
    if (a.type === "set_option") {
      return `set ${colName(columns, a.columnId)} to ${optName(
        columns,
        a.columnId,
        a.optionId,
      )}`;
    }
    if (a.type === "move_to_group") {
      return `move to ${groupName(groups, a.groupId)}`;
    }
    if (a.type === "set_percent") {
      return `set ${colName(columns, a.columnId)} to ${a.percent}%`;
    }
    if (a.type === "assign_person") {
      return `assign ${memberName(members, a.userId)} in ${colName(
        columns,
        a.columnId,
      )}`;
    }
    return "do nothing";
  });

  return `${when}${condClause(condition, columns)}, ${thens.join(" and ")}.`;
}

export function AutomationsDialog({
  boardId,
  columns,
  members,
  groups = [],
  open,
  onOpenChange,
  seedDraft,
  canEdit = true,
  workSettings,
}: {
  boardId: string;
  columns: CacheColumn[];
  members: BuilderMember[];
  groups?: BuilderGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A prefilled draft (e.g. from a Board Intelligence suggestion) that opens
   *  the dialog straight into the builder, seeded, instead of the rule list. */
  seedDraft?: Draft;
  /** False for view-only access: the rules and their run history still read,
   *  but nothing that writes is offered — no builder, no AI draft, no
   *  enable/disable switch, no delete. RLS (`can_edit_board`) refuses those
   *  writes anyway; a control whose only outcome is failure is worse than
   *  none. */
  canEdit?: boolean;
  /** The board's Work tracking settings, so recipes prefill its real owner
   *  and due columns. Absent = the automatic choice. */
  workSettings?: Partial<BoardWorkSettings>;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"list" | "build">("list");
  const [initialDraft, setInitialDraft] = useState<Draft | undefined>();
  const [builderKey, setBuilderKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiWarnings, setAiWarnings] = useState<string[]>([]);

  const { data: rules = [], isLoading } = useQuery({
    queryKey: automationsKey(boardId),
    enabled: open,
    staleTime: 30_000,
    queryFn: () => getAutomations(boardId),
  });

  const { data: isAdmin = false } = useQuery({
    queryKey: ["board-admin", boardId] as const,
    // Only the builder's webhook option reads this, and a viewer has no builder.
    enabled: open && canEdit,
    staleTime: 60_000,
    queryFn: () => getBoardAdminStatus(boardId),
  });

  const create = useMutation({
    mutationFn: async (draft: Draft) => {
      assertOnline();
      const res = await createAutomation({ boardId, ...draft });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: automationsKey(boardId) });
      setMode("list");
      setInitialDraft(undefined);
    },
    onError: (e: Error) => setError(e.message),
  });

  // NL → automation draft. Never persists: it seeds the builder (the recipe
  // seam) so the human reviews and clicks Save (createAutomation) — the sole
  // write path, unchanged.
  const generate = useMutation({
    mutationFn: async (prompt: string) => {
      assertOnline();
      const res = await generateAutomationDraft({ boardId, prompt });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onSuccess: (data) => {
      startBuild(data.draft);
      setAiWarnings(data.warnings);
    },
    onError: (e: Error) => setError(e.message),
  });

  const toggle = useMutation({
    mutationFn: async (vars: { id: string; enabled: boolean }) => {
      assertOnline();
      const res = await updateAutomation(vars);
      if (!res.ok) throw new Error(res.error);
    },
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: automationsKey(boardId) });
      const previous = qc.getQueryData<Automation[]>(automationsKey(boardId));
      qc.setQueryData<Automation[]>(automationsKey(boardId), (prev) =>
        (prev ?? []).map((r) =>
          r.id === vars.id ? { ...r, enabled: vars.enabled } : r,
        ),
      );
      return { previous };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(automationsKey(boardId), ctx.previous);
      showMutationError(
        "Couldn't update the automation — your change was undone.",
        err,
      );
      // The server refused, so the cached list may be what is wrong (the rule
      // was deleted elsewhere, or edit access was lost) — re-read the truth.
      qc.invalidateQueries({ queryKey: automationsKey(boardId) });
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      assertOnline();
      const res = await deleteAutomation({ id });
      if (!res.ok) throw new Error(res.error);
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: automationsKey(boardId) });
      const previous = qc.getQueryData<Automation[]>(automationsKey(boardId));
      qc.setQueryData<Automation[]>(automationsKey(boardId), (prev) =>
        (prev ?? []).filter((r) => r.id !== id),
      );
      return { previous };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(automationsKey(boardId), ctx.previous);
      showMutationError(
        "Couldn't delete the automation — it was restored.",
        err,
      );
      qc.invalidateQueries({ queryKey: automationsKey(boardId) });
    },
  });

  // Recipe availability: which quick-starts can be offered given the board.
  const statusColumns = useMemo(
    () => columns.filter((c) => c.kind === "status" || c.kind === "dropdown"),
    [columns],
  );
  const peopleColumns = useMemo(
    () => columns.filter((c) => c.kind === "people"),
    [columns],
  );
  const dateColumns = useMemo(
    () => columns.filter((c) => c.kind === "date"),
    [columns],
  );
  // Percent-sync recipes need a real status column (the completeness column,
  // matching the overdue tint's definition) plus a percent column.
  const pureStatusColumns = useMemo(
    () => columns.filter((c) => c.kind === "status"),
    [columns],
  );
  const percentColumns = useMemo(
    () => columns.filter((c) => c.kind === "percent"),
    [columns],
  );
  const { ownerColumnId, dueColumnId } = recipeRoleColumns(
    columns,
    workSettings,
  );
  const canNotifyOwner = statusColumns.length > 0 && peopleColumns.length > 0;
  const canSetOption = statusColumns.length >= 2;
  const canDateReachedSetOption =
    dateColumns.length > 0 && statusColumns.length > 0;
  const canDueSoonNotify = dateColumns.length > 0 && peopleColumns.length > 0;
  const canPercentSync =
    pureStatusColumns.length > 0 && percentColumns.length > 0;

  /** The option of the first status column that the shared Work tracking
   *  guess reads as "completed" (`guessCompletedOption`; fallback: its first
   *  option — the builder's picker lets the user correct it). */
  function doneOptionId(): string {
    const opts = pureStatusColumns[0]
      ? columnOptions(pureStatusColumns[0])
      : [];
    return (guessCompletedOption(opts) ?? opts[0])?.id ?? "";
  }

  function startBuild(draft?: Draft) {
    setError(null);
    setAiWarnings([]);
    setAiPrompt("");
    setInitialDraft(draft);
    setBuilderKey((k) => k + 1);
    setMode("build");
  }

  // The dock asked for a specific rule, so the list is not what the user came
  // for. Edge-triggered on the draft identity: re-seeding on every render would
  // wipe edits the user had already made to the seeded draft.
  const seeded = useRef<Draft | undefined>(undefined);
  useEffect(() => {
    // A viewer never reaches the builder, whoever asked for it.
    if (!open || !canEdit || !seedDraft || seeded.current === seedDraft) return;
    seeded.current = seedDraft;
    startBuild(seedDraft);
  }, [open, canEdit, seedDraft]);

  function closeAll(next: boolean) {
    if (!next) {
      setMode("list");
      setInitialDraft(undefined);
      setError(null);
      setAiWarnings([]);
      setAiPrompt("");
      seeded.current = undefined;
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={closeAll}>
      <DialogContent className="w-[calc(100%-2rem)] scroll-pb-20 [overflow-wrap:anywhere] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="size-4" /> Automations
          </DialogTitle>
          <DialogDescription>
            Run actions automatically when items change, are created, or are
            assigned.
          </DialogDescription>
        </DialogHeader>

        {!canEdit ? (
          <p className="bg-surface-muted text-muted-foreground flex items-start gap-2 rounded-md border px-3 py-2 text-xs">
            <Eye className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              <span className="text-foreground font-medium">View only.</span>{" "}
              You can see this board&apos;s automations and what they ran. Only
              editors can add or change them.
            </span>
          </p>
        ) : null}

        {mode === "build" && canEdit ? (
          <div className="flex min-w-0 flex-col gap-4">
            {/* Describe an automation (NL → draft; seeds the builder for review) */}
            {!initialDraft ? (
              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                  <Sparkles className="size-3.5" /> Describe an automation
                </p>
                <div className="flex gap-2">
                  <Input
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    maxLength={1000}
                    aria-label="Describe an automation"
                    placeholder="e.g. When status changes to Done, notify the owner"
                    disabled={generate.isPending}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        aiPrompt.trim().length >= 3 &&
                        !generate.isPending
                      ) {
                        e.preventDefault();
                        generate.mutate(aiPrompt.trim());
                      }
                    }}
                  />
                  <Button
                    type="button"
                    onClick={() => generate.mutate(aiPrompt.trim())}
                    disabled={aiPrompt.trim().length < 3 || generate.isPending}
                  >
                    {generate.isPending ? "Generating…" : "Generate"}
                  </Button>
                </div>
              </div>
            ) : null}

            {aiWarnings.length > 0 ? (
              <div className="bg-surface-muted text-muted-foreground rounded-md border p-3 text-xs">
                <p className="mb-1 font-medium">Adjusted a few things:</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  {aiWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Recipe quick-starts */}
            {(canNotifyOwner ||
              canSetOption ||
              statusColumns.length > 0 ||
              peopleColumns.length > 0 ||
              canDateReachedSetOption ||
              canDueSoonNotify ||
              canPercentSync) &&
            !initialDraft ? (
              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground text-xs font-medium">
                  Start from a recipe
                </p>
                <div className="flex flex-wrap gap-2 [&>button]:h-auto [&>button]:max-w-full [&>button]:py-1.5 [&>button]:whitespace-normal pointer-coarse:[&>button]:min-h-11">
                  {canNotifyOwner ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        startBuild(
                          recipeNotifyOwner(
                            statusColumns[0].id,
                            null,
                            ownerColumnId ?? peopleColumns[0].id,
                          ),
                        )
                      }
                    >
                      Notify owner on status change
                    </Button>
                  ) : null}
                  {canSetOption ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const target = statusColumns[1];
                        const toOpt = columnOptions(target)[0]?.id ?? "";
                        startBuild(
                          recipeSetOption(
                            statusColumns[0].id,
                            null,
                            target.id,
                            toOpt,
                          ),
                        );
                      }}
                    >
                      Set another column on status change
                    </Button>
                  ) : null}
                  {statusColumns.length > 0 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const target = statusColumns[0];
                        const toOpt = columnOptions(target)[0]?.id ?? "";
                        startBuild(
                          recipeItemCreatedSetOption(target.id, toOpt),
                        );
                      }}
                    >
                      Set a column when an item is created
                    </Button>
                  ) : null}
                  {peopleColumns.length > 0 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        startBuild(
                          recipePersonAssignedNotify(
                            ownerColumnId ?? peopleColumns[0].id,
                          ),
                        )
                      }
                    >
                      Notify on assignment
                    </Button>
                  ) : null}
                  {canDateReachedSetOption ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const target = statusColumns[0];
                        const toOpt = columnOptions(target)[0]?.id ?? "";
                        startBuild(
                          recipeDateReachedSetOption(
                            dueColumnId ?? dateColumns[0].id,
                            target.id,
                            toOpt,
                          ),
                        );
                      }}
                    >
                      Set status when date is reached
                    </Button>
                  ) : null}
                  {canDueSoonNotify ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        startBuild(
                          recipeDueSoonNotifyOwner(
                            dueColumnId ?? dateColumns[0].id,
                            ownerColumnId ?? peopleColumns[0].id,
                          ),
                        )
                      }
                    >
                      Notify owner before due date
                    </Button>
                  ) : null}
                  {canPercentSync ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        startBuild(
                          recipeCompletedSetsPercent(
                            pureStatusColumns[0].id,
                            doneOptionId(),
                            percentColumns[0].id,
                          ),
                        )
                      }
                    >
                      Completed sets 100%
                    </Button>
                  ) : null}
                  {canPercentSync ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        startBuild(
                          recipePercentSetsCompleted(
                            percentColumns[0].id,
                            pureStatusColumns[0].id,
                            doneOptionId(),
                          ),
                        )
                      }
                    >
                      100% sets Completed
                    </Button>
                  ) : null}
                  {isAdmin && statusColumns.length > 0 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        startBuild(
                          recipeStatusChangedWebhook(
                            statusColumns[0].id,
                            null,
                            "",
                          ),
                        )
                      }
                    >
                      Call a webhook on status change
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}

            <AutomationBuilder
              key={builderKey}
              columns={columns}
              members={members}
              groups={groups}
              initial={initialDraft}
              canWebhook={isAdmin}
              boardId={boardId}
              onSubmit={(draft) => create.mutate(draft)}
              onCancel={() => {
                setMode("list");
                setInitialDraft(undefined);
                setError(null);
                setAiWarnings([]);
                setAiPrompt("");
              }}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex max-h-[50vh] flex-col gap-3 overflow-auto">
              {isLoading ? (
                <SkeletonRows label="Loading automations" rowClassName="h-20" />
              ) : rules.length === 0 ? (
                <EmptyState
                  className="p-8"
                  title={canEdit ? "No automations yet" : undefined}
                >
                  {canEdit
                    ? "Pick a recipe or create your own, and the board does the routine step for you."
                    : "This board has no automations."}
                </EmptyState>
              ) : (
                rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="bg-surface flex flex-col gap-2 rounded-md border p-3"
                  >
                    <div className="flex items-center gap-3">
                      {canEdit ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rule.enabled}
                          aria-label={
                            rule.enabled
                              ? "Disable automation"
                              : "Enable automation"
                          }
                          onClick={() =>
                            toggle.mutate({
                              id: rule.id,
                              enabled: !rule.enabled,
                            })
                          }
                          className={cn(
                            "focus-visible:ring-ring relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none",
                            rule.enabled ? "bg-primary" : "bg-muted",
                          )}
                        >
                          <span
                            className={cn(
                              "bg-background inline-block size-4 rounded-full shadow transition-transform",
                              rule.enabled
                                ? "translate-x-4"
                                : "translate-x-0.5",
                            )}
                          />
                        </button>
                      ) : (
                        // The same fact the switch states, as text: a viewer
                        // reads whether the rule is running, and cannot flip it.
                        <Kicker
                          size="xs"
                          className={cn(
                            "w-9 shrink-0 rounded-sm border px-1 py-0.5 text-center",
                            rule.enabled && "border-border-bright",
                          )}
                        >
                          {rule.enabled ? "On" : "Off"}
                        </Kicker>
                      )}
                      <p
                        className={cn(
                          "min-w-0 flex-1 text-sm",
                          !rule.enabled && "text-muted-foreground",
                        )}
                      >
                        {rule.name ? (
                          <span className="font-medium">{rule.name}: </span>
                        ) : null}
                        {summarize(rule, columns, members, groups)}
                      </p>
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Delete automation"
                          onClick={() => remove.mutate(rule.id)}
                        >
                          <Trash2 className="text-destructive size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                    <RecentRuns automationId={rule.id} />
                  </div>
                ))
              )}
            </div>

            {canEdit ? (
              <div>
                <Button onClick={() => startBuild()}>
                  <Plus className="size-4" /> New automation
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
