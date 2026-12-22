"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PlanningField } from "@/components/planning/fields";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { updateGoal } from "@/lib/goals/actions";
import { GOAL_STATUS_LABEL } from "@/lib/goals/view";
import { memberLabel, UNKNOWN_MEMBER } from "@/lib/ui/member-label";
import type { GoalLink } from "@/lib/goals/queries";
import type { GoalNode, GoalStatus, RowOwner } from "@/lib/goals/types";
import type { Tables } from "@/types/database.types";
import { DeleteGoalDialog } from "./DeleteGoalDialog";
import { GoalLinksEditor } from "./GoalLinksEditor";
import { GoalPaceBlock } from "./GoalPaceBlock";
import { GoalSubgoals } from "./GoalSubgoals";

type Patch = Omit<Parameters<typeof updateGoal>[0], "goalId">;

/** What the text and date inputs hold, as strings, from a saved goal. */
function draftOf(goal: GoalNode) {
  return {
    name: goal.name,
    description: goal.description ?? "",
    startDate: goal.startDate ?? "",
    dueDate: goal.dueDate ?? "",
    percent: goal.percent?.toString() ?? "",
    startValue: goal.startValue?.toString() ?? "",
    currentValue: goal.currentValue?.toString() ?? "",
    targetValue: goal.targetValue?.toString() ?? "",
    unit: goal.unit ?? "",
  };
}
type Draft = ReturnType<typeof draftOf>;
type Field = keyof Draft | "status" | "ownerId";

const num = (s: string): number | null => (s.trim() === "" ? null : Number(s));

/**
 * The goal's fields. Each saves when it is left, only if it changed, and shows
 * its own error. Dates, and the two ends of a number, are checked together and
 * sent together, so the server can check them as a pair too.
 */
export function GoalEditor({
  goal,
  members,
  boards,
  links,
  today,
  currentUserId,
  otherOrgName,
  onClose,
  onOpenGoal,
  onGoalPatched,
}: {
  goal: GoalNode;
  members: RowOwner[];
  boards: { id: string; name: string }[];
  links: GoalLink[];
  today: string;
  currentUserId: string;
  /** Set when the goal belongs to an organisation that is not the active one. */
  otherOrgName: string | null;
  onClose: () => void;
  onOpenGoal: (id: string) => void;
  onGoalPatched?: (goal: Tables<"goals">) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(goal));
  const [error, setError] = useState<{ field: Field; text: string } | null>(
    null,
  );
  const status = useFieldStatus(error?.text);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const set = (field: keyof Draft) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [field]: e.target.value }));
  const errorProps = (field: Field) =>
    error?.field === field
      ? status.controlProps
      : { "aria-describedby": undefined, "aria-invalid": undefined };
  const errorText = (...fields: Field[]) =>
    error && fields.includes(error.field) ? (
      <FieldStatus field={status} />
    ) : null;

  async function save(field: Field, patch: Patch): Promise<boolean> {
    setError(null);
    const res = await updateGoal({ goalId: goal.id, ...patch });
    if (res.ok) {
      onGoalPatched?.(res.data.goal); // reconcile locally — no page refetch
      return true;
    }
    if (!mounted.current) {
      // The panel closed while saving; the field that could show this is gone.
      toast.error(`"${goal.name}" was not saved. ${res.error}`);
      return false;
    }
    // Put back only what this save tried to change.
    const saved = draftOf(goal);
    setDraft((d) => {
      const next = { ...d };
      for (const key of Object.keys(patch))
        if (key in saved) next[key as keyof Draft] = saved[key as keyof Draft];
      return next;
    });
    setError({ field, text: res.error });
    return false;
  }

  function commitName() {
    const name = draft.name.trim();
    if (!name) {
      setError({ field: "name", text: "Give the goal a name." });
      return;
    }
    if (name !== goal.name) void save("name", { name });
  }
  function commitDates(field: "startDate" | "dueDate") {
    const { startDate, dueDate } = draft;
    if (startDate && dueDate && dueDate < startDate) {
      setError({ field, text: "The due date is before the start date." });
      return;
    }
    if (
      startDate === (goal.startDate ?? "") &&
      dueDate === (goal.dueDate ?? "")
    ) {
      if (error?.field === "startDate" || error?.field === "dueDate")
        setError(null);
      return;
    }
    void save(field, {
      startDate: startDate || null,
      dueDate: dueDate || null,
    });
  }
  function commitPercent() {
    const percent = num(draft.percent);
    if (percent !== null && (percent < 0 || percent > 100)) {
      setError({ field: "percent", text: "Enter a number from 0 to 100." });
      return;
    }
    if (percent !== goal.percent) void save("percent", { percent });
  }
  function commitRange(field: "startValue" | "targetValue") {
    const startValue = num(draft.startValue);
    const targetValue = num(draft.targetValue);
    if (targetValue !== null && (startValue ?? 0) === targetValue) {
      setError({
        field,
        text: "The target must differ from the starting number.",
      });
      return;
    }
    if (startValue !== goal.startValue || targetValue !== goal.targetValue)
      void save(field, { startValue, targetValue });
  }
  function commitCurrent() {
    const currentValue = num(draft.currentValue);
    if (currentValue !== goal.currentValue)
      void save("currentValue", { currentValue });
  }
  function commitText(field: "unit" | "description") {
    const value = draft[field].trim() || null;
    if (value !== (goal[field] ?? null)) void save(field, { [field]: value });
  }

  const ownerListed =
    otherOrgName === null && members.some((m) => m.userId === goal.ownerId);

  return (
    <div className="flex flex-1 flex-col gap-5">
      <GoalPaceBlock
        goal={goal}
        today={today}
        onStatus={(s) => save("status", { status: s })}
      />

      <div className="flex flex-col gap-1.5">
        <PlanningField id="edit-name" label="Name">
          <Input
            id="edit-name"
            className="pointer-coarse:h-11"
            maxLength={200}
            {...errorProps("name")}
            value={draft.name}
            onChange={set("name")}
            onBlur={commitName}
          />
        </PlanningField>
        {errorText("name")}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-2 gap-3">
          <PlanningField id="edit-status" label="Status">
            <Select
              id="edit-status"
              {...errorProps("status")}
              value={goal.status}
              onChange={(e) =>
                void save("status", { status: e.target.value as GoalStatus })
              }
            >
              {(Object.keys(GOAL_STATUS_LABEL) as GoalStatus[]).map((s) => (
                <option key={s} value={s}>
                  {GOAL_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </PlanningField>
          <PlanningField id="edit-owner" label="Owner">
            <Select
              id="edit-owner"
              {...errorProps("ownerId")}
              // The list holds the active organisation's people. Handing a goal
              // to someone outside its own organisation would give them edit
              // rights across that boundary.
              disabled={otherOrgName !== null}
              value={goal.ownerId}
              onChange={(e) =>
                void save("ownerId", { ownerId: e.target.value })
              }
            >
              {ownerListed ? null : (
                <option value={goal.ownerId}>
                  {goal.owner ? memberLabel(goal.owner) : UNKNOWN_MEMBER}
                </option>
              )}
              {otherOrgName === null
                ? members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {memberLabel(m)}
                    </option>
                  ))
                : null}
            </Select>
          </PlanningField>
        </div>
        {errorText("status", "ownerId")}
        {otherOrgName ? (
          <p className="text-muted-foreground text-xs">
            This goal belongs to {otherOrgName}. Switch to it to change the
            owner or add sub-goals.
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-2 gap-3">
          <PlanningField id="edit-start" label="Start date">
            <Input
              id="edit-start"
              type="date"
              className="pointer-coarse:h-11"
              {...errorProps("startDate")}
              value={draft.startDate}
              onChange={set("startDate")}
              onBlur={() => commitDates("startDate")}
            />
          </PlanningField>
          <PlanningField id="edit-due" label="Due date">
            <Input
              id="edit-due"
              type="date"
              className="pointer-coarse:h-11"
              {...errorProps("dueDate")}
              value={draft.dueDate}
              onChange={set("dueDate")}
              onBlur={() => commitDates("dueDate")}
            />
          </PlanningField>
        </div>
        {errorText("startDate", "dueDate")}
      </div>

      {goal.progressMode === "manual_percent" ? (
        <div className="flex flex-col gap-1.5">
          <PlanningField id="edit-percent" label="Percent complete">
            <Input
              id="edit-percent"
              type="number"
              min={0}
              max={100}
              className="pointer-coarse:h-11"
              {...errorProps("percent")}
              value={draft.percent}
              onChange={set("percent")}
              onBlur={commitPercent}
            />
          </PlanningField>
          {errorText("percent")}
        </div>
      ) : null}

      {goal.progressMode === "manual_number" ? (
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <PlanningField id="edit-from" label="Started at">
              <Input
                id="edit-from"
                type="number"
                step="any"
                className="pointer-coarse:h-11"
                placeholder="0"
                {...errorProps("startValue")}
                value={draft.startValue}
                onChange={set("startValue")}
                onBlur={() => commitRange("startValue")}
              />
            </PlanningField>
            <PlanningField id="edit-current" label="Now">
              <Input
                id="edit-current"
                type="number"
                step="any"
                className="pointer-coarse:h-11"
                {...errorProps("currentValue")}
                value={draft.currentValue}
                onChange={set("currentValue")}
                onBlur={commitCurrent}
              />
            </PlanningField>
            <PlanningField id="edit-target" label="Target">
              <Input
                id="edit-target"
                type="number"
                step="any"
                className="pointer-coarse:h-11"
                {...errorProps("targetValue")}
                value={draft.targetValue}
                onChange={set("targetValue")}
                onBlur={() => commitRange("targetValue")}
              />
            </PlanningField>
            <PlanningField id="edit-unit" label="Unit">
              <Input
                id="edit-unit"
                maxLength={40}
                className="pointer-coarse:h-11"
                {...errorProps("unit")}
                value={draft.unit}
                onChange={set("unit")}
                onBlur={() => commitText("unit")}
              />
            </PlanningField>
          </div>
          {errorText("startValue", "currentValue", "targetValue", "unit")}
        </div>
      ) : null}

      {goal.progressMode === "auto_boards" ? (
        <GoalLinksEditor goal={goal} links={links} boards={boards} />
      ) : null}

      <div className="flex flex-col gap-1.5">
        <PlanningField
          id="edit-description"
          label="What does success look like?"
        >
          <Textarea
            id="edit-description"
            maxLength={2000}
            placeholder="Describe the result, so everyone measures the same thing."
            {...errorProps("description")}
            value={draft.description}
            onChange={set("description")}
            onBlur={() => commitText("description")}
          />
        </PlanningField>
        {errorText("description")}
      </div>

      <GoalSubgoals
        goal={goal}
        members={members}
        boards={boards}
        today={today}
        currentUserId={currentUserId}
        canAdd={otherOrgName === null}
        onOpenGoal={onOpenGoal}
      />

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <p className="text-muted-foreground text-xs">
          Changes save when you leave a field.
        </p>
        <DeleteGoalDialog goal={goal} onDeleted={onClose} />
      </div>
    </div>
  );
}
