"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { PlanningField } from "@/components/planning/fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { attempt } from "@/lib/actions/attempt";
import {
  createGoal,
  getStatusColumnsForBoard,
  setGoalLinks,
} from "@/lib/goals/actions";
import { defaultGoalLink } from "@/lib/goals/default-link";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";
import { memberLabel } from "@/lib/ui/member-label";
import type { GoalProgressMode, RowOwner } from "@/lib/goals/types";

const MODES: { mode: GoalProgressMode; label: string; hint: string }[] = [
  {
    mode: "manual_percent",
    label: "A percentage I set",
    hint: "Update it yourself",
  },
  {
    mode: "manual_number",
    label: "A number",
    hint: "From a start to a target",
  },
  {
    mode: "auto_subgoals",
    label: "Sub-goals",
    hint: "Average of what sits under it",
  },
  { mode: "auto_boards", label: "Linked boards", hint: "Share of items done" },
];

type Field = "name" | "target" | "due";
const num = (s: string): number | null => (s.trim() === "" ? null : Number(s));

/** Link the board chosen at creation. Returns what went wrong, or null. */
async function linkBoard(goalId: string, boardId: string) {
  const columns = await attempt(getStatusColumnsForBoard(boardId));
  if (!columns.ok) return columns.error;
  const saved = await attempt(
    setGoalLinks({
      goalId,
      links: [defaultGoalLink(boardId, columns.data.columns)],
    }),
  );
  return saved.ok ? null : saved.error;
}

export function NewGoalDialog({
  members,
  boards,
  currentUserId,
  today,
  parent,
  orgName,
  onCreated,
}: {
  members: RowOwner[];
  boards: { id: string; name: string }[];
  currentUserId: string;
  today: string;
  /** Set to add a sub-goal under this goal. */
  parent?: { id: string; name: string };
  /** Named only when the person belongs to several organisations. */
  orgName?: string;
  onCreated?: () => void;
}) {
  const blank = {
    name: "",
    mode: "manual_percent" as GoalProgressMode,
    from: "0",
    target: "",
    unit: "",
    boardId: "",
    start: today,
    due: "",
    ownerId: currentUserId,
  };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<{ field: Field; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();
  const status = useFieldStatus(error?.text);
  // The dialog stays mounted on failure, so the submit button that disabled
  // itself is still there to take focus back.
  const submitRef = useRestoreFocusAfterPending<HTMLButtonElement>(isPending);
  const prefix = parent ? "sub-goal" : "goal";
  const title = parent ? "Add sub-goal" : "New goal";

  const set = (key: keyof typeof blank) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const errorProps = (field: Field) =>
    error?.field === field
      ? status.controlProps
      : { "aria-describedby": undefined, "aria-invalid": undefined };
  const errorText = (field: Field) =>
    error?.field === field ? <FieldStatus field={status} /> : null;

  function fail(field: Field, text: string) {
    setError({ field, text });
    document.getElementById(`${prefix}-${field}`)?.focus();
  }

  function submit() {
    setError(null);
    const isNumber = form.mode === "manual_number";
    const from = num(form.from) ?? 0;
    const target = num(form.target);
    if (!form.name.trim()) return fail("name", "Give the goal a name.");
    if (isNumber && (target === null || target === from))
      return fail(
        "target",
        "Enter a target that differs from the starting number.",
      );
    if (form.start && form.due && form.due < form.start)
      return fail("due", "The due date is before the start date.");

    startTransition(async () => {
      const res = await attempt(
        createGoal({
          name: form.name,
          progressMode: form.mode,
          ownerId: form.ownerId,
          parentGoalId: parent?.id ?? null,
          status: "on_track",
          startValue: isNumber ? from : null,
          currentValue: isNumber ? from : null,
          targetValue: isNumber ? target : null,
          unit: isNumber ? form.unit.trim() || null : null,
          percent: form.mode === "manual_percent" ? 0 : null,
          startDate: form.start || null,
          dueDate: form.due || null,
        }),
      );
      if (!res.ok) {
        setError({ field: "name", text: res.error });
        return;
      }
      // The goal exists from here on, so a failed link must not look like a
      // failed create: trying again would make a second goal.
      const linkError =
        form.mode === "auto_boards" && form.boardId
          ? await linkBoard(res.data.goal.id, form.boardId)
          : null;
      setOpen(false);
      setForm(blank);
      onCreated?.();
      if (linkError)
        toast.error(
          `Created "${form.name.trim()}", but the board was not linked. Open the goal to link it.`,
        );
      else toast.success(`Created "${form.name.trim()}"`);
      // createGoal revalidates /goals, so the tree with the new goal arrives in
      // the action response — no client refresh.
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setForm(blank);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant={parent ? "outline" : "default"}
        >
          <Plus className="size-4" aria-hidden />
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {parent
              ? `Under ${parent.name}.`
              : `A result you can measure, with a date.${orgName ? ` It is created in ${orgName}.` : ""}`}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            // A sub-goal dialog is rendered inside the panel's React tree.
            e.stopPropagation();
            submit();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <PlanningField id={`${prefix}-name`} label="Goal name">
              <Input
                id={`${prefix}-name`}
                className="pointer-coarse:h-11"
                value={form.name}
                onChange={set("name")}
                placeholder="Ship the beta to 20 customers"
                maxLength={200}
                autoFocus
                {...errorProps("name")}
              />
            </PlanningField>
            {errorText("name")}
          </div>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">
              How is progress measured?
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {MODES.filter((m) => !(parent && m.mode === "auto_subgoals")).map(
                (m) => (
                  <label
                    key={m.mode}
                    className="has-checked:border-primary has-checked:bg-state-selected hover:border-border-hover has-focus-visible:ring-ring flex cursor-pointer flex-col rounded-lg border px-3 py-2 transition-colors has-focus-visible:ring-2"
                  >
                    <input
                      type="radio"
                      name={`${prefix}-mode`}
                      className="sr-only"
                      checked={form.mode === m.mode}
                      onChange={() => {
                        setForm((f) => ({ ...f, mode: m.mode }));
                        setError(null);
                      }}
                    />
                    <span className="text-sm font-medium">{m.label}</span>
                    <span className="text-muted-foreground text-xs">
                      {m.hint}
                    </span>
                  </label>
                ),
              )}
            </div>
          </fieldset>

          {form.mode === "manual_number" ? (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-3 gap-3">
                <PlanningField id={`${prefix}-from`} label="Starting at">
                  <Input
                    id={`${prefix}-from`}
                    type="number"
                    step="any"
                    className="pointer-coarse:h-11"
                    value={form.from}
                    onChange={set("from")}
                  />
                </PlanningField>
                <PlanningField id={`${prefix}-target`} label="Target">
                  <Input
                    id={`${prefix}-target`}
                    type="number"
                    step="any"
                    className="pointer-coarse:h-11"
                    value={form.target}
                    onChange={set("target")}
                    placeholder="100"
                    {...errorProps("target")}
                  />
                </PlanningField>
                <PlanningField id={`${prefix}-unit`} label="Unit">
                  <Input
                    id={`${prefix}-unit`}
                    className="pointer-coarse:h-11"
                    value={form.unit}
                    onChange={set("unit")}
                    placeholder="customers"
                    maxLength={40}
                  />
                </PlanningField>
              </div>
              {errorText("target")}
            </div>
          ) : null}
          {form.mode === "auto_boards" ? (
            <PlanningField
              id={`${prefix}-board`}
              label="Board"
              hint="You can link more boards after creating the goal."
            >
              <Select
                id={`${prefix}-board`}
                value={form.boardId}
                onChange={set("boardId")}
              >
                <option value="">Choose later</option>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </PlanningField>
          ) : null}
          {form.mode === "auto_subgoals" ? (
            <p className="text-muted-foreground text-xs">
              Add the sub-goals after creating this one.
            </p>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-3">
              <PlanningField id={`${prefix}-start`} label="Start date">
                <Input
                  id={`${prefix}-start`}
                  type="date"
                  className="pointer-coarse:h-11"
                  value={form.start}
                  onChange={set("start")}
                />
              </PlanningField>
              <PlanningField id={`${prefix}-due`} label="Due date">
                <Input
                  id={`${prefix}-due`}
                  type="date"
                  className="pointer-coarse:h-11"
                  value={form.due}
                  onChange={set("due")}
                  {...errorProps("due")}
                />
              </PlanningField>
            </div>
            {errorText("due")}
          </div>

          <PlanningField id={`${prefix}-owner`} label="Owner">
            <Select
              id={`${prefix}-owner`}
              value={form.ownerId}
              onChange={set("ownerId")}
            >
              {members.some((m) => m.userId === currentUserId) ? null : (
                <option value={currentUserId}>Me</option>
              )}
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {memberLabel(m)}
                </option>
              ))}
            </Select>
          </PlanningField>

          <DialogFooter>
            <Button ref={submitRef} type="submit" disabled={isPending}>
              {isPending ? "Creating…" : "Create goal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
