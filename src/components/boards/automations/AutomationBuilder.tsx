"use client";

import { useState } from "react";
import { Trash2, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  FilterBuilder,
  type FilterColumn,
} from "@/components/dashboards/FilterBuilder";
import type { CacheColumn } from "@/lib/boards/cache";
import type { ListFilter } from "@/lib/validations/dashboards";
import type {
  AutomationAction,
  AutomationTrigger,
} from "@/lib/validations/automations";
import type { Draft } from "@/components/boards/automations/recipes";
import {
  ANY,
  CONDITION_KINDS,
  columnOptions,
  isActionComplete,
  isConditionComplete,
  nextId,
  stripId,
  withIds,
  type BuilderGroup,
  type BuilderMember,
  type DateDirection,
  type DraftAction,
  type TriggerType,
  fieldClass,
} from "@/components/boards/automations/builder-utils";
import {
  AiStepRow,
  AssignPersonRow,
  MoveToGroupRow,
  NotifyRow,
  SetOptionRow,
  SetPercentRow,
  WebhookRow,
} from "@/components/boards/automations/ActionRows";
import { Select } from "@/components/ui/select";

export {
  columnOptions,
  type BuilderGroup,
  type BuilderMember,
} from "@/components/boards/automations/builder-utils";

export function AutomationBuilder({
  columns,
  members,
  groups = [],
  initial,
  canWebhook = false,
  boardId,
  onSubmit,
  onCancel,
}: {
  columns: CacheColumn[];
  members: BuilderMember[];
  groups?: BuilderGroup[];
  initial?: Draft;
  canWebhook?: boolean;
  /** Enables the AI-step "Test this step" dry-run (needs a board to sample). */
  boardId?: string;
  onSubmit: (draft: Draft) => void;
  onCancel: () => void;
}) {
  const statusColumns = columns.filter(
    (c) => c.kind === "status" || c.kind === "dropdown",
  );
  const peopleColumns = columns.filter((c) => c.kind === "people");
  const dateColumns = columns.filter((c) => c.kind === "date");
  const percentColumns = columns.filter((c) => c.kind === "percent");
  const conditionColumns: FilterColumn[] = columns
    .filter((c) => CONDITION_KINDS.includes(c.kind))
    .map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      options: columnOptions(c),
    }));

  const it = initial?.trigger;
  const [triggerType, setTriggerType] = useState<TriggerType>(
    it?.type ?? (statusColumns[0] ? "status_changed" : "item_created"),
  );
  const [statusColId, setStatusColId] = useState<string>(
    it?.type === "status_changed" ? it.columnId : (statusColumns[0]?.id ?? ""),
  );
  const [statusOptId, setStatusOptId] = useState<string>(
    it?.type === "status_changed" ? (it.toOptionId ?? ANY) : ANY,
  );
  const [peopleColId, setPeopleColId] = useState<string>(
    it?.type === "person_assigned" ? it.columnId : (peopleColumns[0]?.id ?? ""),
  );
  const [dateColId, setDateColId] = useState<string>(
    it?.type === "date_reached" ? it.columnId : (dateColumns[0]?.id ?? ""),
  );
  const [percentColId, setPercentColId] = useState<string>(
    it?.type === "percent_reached"
      ? it.columnId
      : (percentColumns[0]?.id ?? ""),
  );
  const [percentThreshold, setPercentThreshold] = useState<number>(
    it?.type === "percent_reached" ? (it.percent ?? 100) : 100,
  );
  const [dateDirection, setDateDirection] = useState<DateDirection>(() => {
    if (it?.type === "date_reached") {
      if (it.offsetDays === 0) return "on";
      return it.offsetDays < 0 ? "before" : "after";
    }
    return "before";
  });
  const [dateCount, setDateCount] = useState<number>(() => {
    if (it?.type === "date_reached" && it.offsetDays !== 0) {
      return Math.abs(it.offsetDays);
    }
    return 3;
  });
  const [actions, setActions] = useState<DraftAction[]>(() =>
    initial ? withIds(initial.actions) : [],
  );
  const [condition, setCondition] = useState<ListFilter>(() => ({
    combinator: initial?.condition?.combinator ?? "and",
    conditions: initial?.condition?.conditions ?? [],
  }));
  const [showCondition, setShowCondition] = useState<boolean>(
    () => (initial?.condition?.conditions?.length ?? 0) > 0,
  );

  const trigger: AutomationTrigger =
    triggerType === "status_changed"
      ? {
          type: "status_changed",
          columnId: statusColId,
          toOptionId: statusOptId === ANY ? null : statusOptId,
        }
      : triggerType === "person_assigned"
        ? { type: "person_assigned", columnId: peopleColId }
        : triggerType === "date_reached"
          ? {
              type: "date_reached",
              columnId: dateColId,
              offsetDays:
                dateDirection === "on"
                  ? 0
                  : dateDirection === "before"
                    ? -Math.abs(dateCount)
                    : Math.abs(dateCount),
            }
          : triggerType === "percent_reached"
            ? {
                type: "percent_reached",
                columnId: percentColId,
                percent: percentThreshold,
              }
            : { type: "item_created" };

  const triggerValid =
    triggerType === "status_changed"
      ? !!statusColId
      : triggerType === "person_assigned"
        ? !!peopleColId
        : triggerType === "date_reached"
          ? !!dateColId
          : triggerType === "percent_reached"
            ? !!percentColId
            : true;

  const valid =
    triggerValid && actions.length > 0 && actions.every(isActionComplete);

  const triggerColumn = statusColumns.find((c) => c.id === statusColId);
  const triggerOpts = triggerColumn ? columnOptions(triggerColumn) : [];

  function updateAction(id: string, next: AutomationAction) {
    setActions((prev) =>
      prev.map((a) => (a._id === id ? { ...next, _id: id } : a)),
    );
  }
  function removeAction(id: string) {
    setActions((prev) => prev.filter((a) => a._id !== id));
  }
  function addNotify() {
    setActions((prev) => [
      ...prev,
      {
        _id: nextId(),
        type: "notify",
        recipient: {
          kind: "owner",
          peopleColumnId: peopleColumns[0]?.id ?? "",
        },
      },
    ]);
  }
  function addSetOption() {
    setActions((prev) => [
      ...prev,
      { _id: nextId(), type: "set_option", columnId: "", optionId: "" },
    ]);
  }
  function addWebhook() {
    setActions((prev) => [
      ...prev,
      { _id: nextId(), type: "call_webhook", url: "" },
    ]);
  }
  function addMoveToGroup() {
    setActions((prev) => [
      ...prev,
      { _id: nextId(), type: "move_to_group", groupId: "" },
    ]);
  }
  function addSetPercent() {
    setActions((prev) => [
      ...prev,
      {
        _id: nextId(),
        type: "set_percent",
        columnId: percentColumns[0]?.id ?? "",
        percent: 100,
      },
    ]);
  }
  function addAssignPerson() {
    setActions((prev) => [
      ...prev,
      {
        _id: nextId(),
        type: "assign_person",
        columnId: peopleColumns[0]?.id ?? "",
        userId: "",
      },
    ]);
  }
  function addAiStep() {
    setActions((prev) => [
      ...prev,
      {
        _id: nextId(),
        type: "ai_step",
        instruction: "",
        allow: ["set_option"],
      },
    ]);
  }

  function submit() {
    if (!valid) return;
    const cleaned = condition.conditions.filter((c) => {
      const col = columns.find((x) => x.id === c.columnId);
      return col && isConditionComplete(c, col.kind);
    });
    const cond =
      showCondition && cleaned.length > 0
        ? { combinator: condition.combinator ?? "and", conditions: cleaned }
        : undefined;
    onSubmit({ trigger, actions: actions.map(stripId), condition: cond });
  }

  return (
    <div className="@container flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]">
      {/* When */}
      <fieldset className="bg-surface flex min-w-0 flex-col gap-2 rounded-md border p-3">
        <legend className="text-muted-foreground px-1 text-xs font-medium">
          When
        </legend>
        <label className="text-sm">
          <span className="text-muted-foreground">Trigger</span>
          <Select
            aria-label="Trigger type"
            className="mt-1 w-full"
            value={triggerType}
            onChange={(e) => setTriggerType(e.target.value as TriggerType)}
          >
            <option value="status_changed">A status or dropdown changes</option>
            <option value="item_created">An item is created</option>
            <option value="person_assigned">A person is assigned</option>
            <option value="date_reached">Date reached</option>
            <option value="percent_reached">
              A percent reaches a threshold
            </option>
          </Select>
        </label>

        {triggerType === "status_changed" ? (
          statusColumns.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Add a Status or Dropdown column to use this trigger.
            </p>
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-2 @sm:grid-cols-2">
              <label className="text-sm">
                <span className="text-muted-foreground">Column</span>
                <Select
                  aria-label="Trigger column"
                  className="mt-1 w-full"
                  value={statusColId}
                  onChange={(e) => {
                    setStatusColId(e.target.value);
                    setStatusOptId(ANY);
                  }}
                >
                  {statusColumns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-sm">
                <span className="text-muted-foreground">Changes to</span>
                <Select
                  aria-label="Trigger value"
                  className="mt-1 w-full"
                  value={statusOptId}
                  onChange={(e) => setStatusOptId(e.target.value)}
                >
                  <option value={ANY}>Any value</option>
                  {triggerOpts.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
          )
        ) : null}

        {triggerType === "person_assigned" ? (
          peopleColumns.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Add a People column to use this trigger.
            </p>
          ) : (
            <label className="text-sm">
              <span className="text-muted-foreground">People column</span>
              <Select
                aria-label="People column"
                className="mt-1 w-full"
                value={peopleColId}
                onChange={(e) => setPeopleColId(e.target.value)}
              >
                {peopleColumns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </label>
          )
        ) : null}

        {triggerType === "item_created" ? (
          <p className="text-muted-foreground text-sm">
            Runs when a new item is added. Tip: cells are empty at creation —
            pair with &ldquo;Set a column&rdquo;.
          </p>
        ) : null}

        {triggerType === "date_reached" ? (
          dateColumns.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Add a Date column to use this trigger.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <label className="text-sm">
                <span className="text-muted-foreground">Date column</span>
                <Select
                  aria-label="Date column"
                  className="mt-1 w-full"
                  value={dateColId}
                  onChange={(e) => setDateColId(e.target.value)}
                >
                  {dateColumns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
              <div className="grid min-w-0 grid-cols-1 gap-2 @sm:grid-cols-2">
                <label className="text-sm">
                  <span className="text-muted-foreground">Direction</span>
                  <Select
                    aria-label="Direction"
                    className="mt-1 w-full"
                    value={dateDirection}
                    onChange={(e) =>
                      setDateDirection(e.target.value as DateDirection)
                    }
                  >
                    <option value="before">N days before</option>
                    <option value="on">On the date</option>
                    <option value="after">N days after</option>
                  </Select>
                </label>
                <label className="text-sm">
                  <span className="text-muted-foreground">Days</span>
                  <input
                    aria-label="Days count"
                    type="number"
                    min={1}
                    max={365}
                    className={fieldClass}
                    value={dateCount}
                    disabled={dateDirection === "on"}
                    onChange={(e) =>
                      setDateCount(
                        Math.max(1, parseInt(e.target.value, 10) || 1),
                      )
                    }
                  />
                </label>
              </div>
            </div>
          )
        ) : null}

        {triggerType === "percent_reached" ? (
          percentColumns.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Add a Percent column to use this trigger.
            </p>
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-2 @sm:grid-cols-2">
              <label className="text-sm">
                <span className="text-muted-foreground">Percent column</span>
                <Select
                  aria-label="Percent column"
                  className="mt-1 w-full"
                  value={percentColId}
                  onChange={(e) => setPercentColId(e.target.value)}
                >
                  {percentColumns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-sm">
                <span className="text-muted-foreground">Reaches (%)</span>
                <input
                  aria-label="Percent threshold"
                  type="number"
                  min={1}
                  max={100}
                  className={fieldClass}
                  value={percentThreshold}
                  onChange={(e) =>
                    setPercentThreshold(
                      Math.min(
                        100,
                        Math.max(1, parseInt(e.target.value, 10) || 100),
                      ),
                    )
                  }
                />
              </label>
            </div>
          )
        ) : null}
      </fieldset>

      {/* If (optional) */}
      <fieldset className="bg-surface flex min-w-0 flex-col gap-2 rounded-md border p-3">
        <legend className="text-muted-foreground px-1 text-xs font-medium">
          If (optional)
        </legend>
        {conditionColumns.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Add a status, text, number, or date column to filter.
          </p>
        ) : showCondition ? (
          <>
            <FilterBuilder
              columns={conditionColumns}
              value={condition}
              onChange={setCondition}
            />
            <div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowCondition(false);
                  setCondition({ combinator: "and", conditions: [] });
                }}
              >
                Remove condition
              </Button>
            </div>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowCondition(true)}
          >
            <Plus className="size-3.5" /> Add condition
          </Button>
        )}
      </fieldset>

      {/* Then */}
      <fieldset className="bg-surface flex min-w-0 flex-col gap-2 rounded-md border p-3">
        <legend className="text-muted-foreground px-1 text-xs font-medium">
          Then
        </legend>

        {actions.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Add at least one action.
          </p>
        ) : (
          actions.map((action) => (
            <div
              key={action._id}
              className="flex min-w-0 items-start gap-2 rounded-md border p-2"
            >
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 @md:grid-cols-2">
                {action.type === "notify" ? (
                  <NotifyRow
                    action={action}
                    peopleColumns={peopleColumns}
                    members={members}
                    onChange={(next) => updateAction(action._id, next)}
                  />
                ) : action.type === "call_webhook" ? (
                  <WebhookRow
                    action={action}
                    onChange={(next) => updateAction(action._id, next)}
                  />
                ) : action.type === "set_option" ? (
                  <SetOptionRow
                    action={action}
                    statusColumns={statusColumns}
                    onChange={(next) => updateAction(action._id, next)}
                  />
                ) : action.type === "move_to_group" ? (
                  <MoveToGroupRow
                    action={action}
                    groups={groups}
                    onChange={(next) => updateAction(action._id, next)}
                  />
                ) : action.type === "set_percent" ? (
                  <SetPercentRow
                    action={action}
                    percentColumns={percentColumns}
                    onChange={(next) => updateAction(action._id, next)}
                  />
                ) : action.type === "ai_step" ? (
                  <AiStepRow
                    action={action}
                    boardId={boardId}
                    onChange={(next) => updateAction(action._id, next)}
                  />
                ) : action.type === "assign_person" ? (
                  <AssignPersonRow
                    action={action}
                    peopleColumns={peopleColumns}
                    members={members}
                    onChange={(next) => updateAction(action._id, next)}
                  />
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remove action"
                onClick={() => removeAction(action._id)}
              >
                <Trash2 className="text-muted-foreground size-3.5" />
              </Button>
            </div>
          ))
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={addNotify}>
            <Plus className="size-3.5" /> Notify
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addSetOption}
          >
            <Plus className="size-3.5" /> Set a column
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addMoveToGroup}
          >
            <Plus className="size-3.5" /> Move to group
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={addAiStep}>
            <Plus className="size-3.5" /> AI step
          </Button>
          {peopleColumns.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addAssignPerson}
            >
              <Plus className="size-3.5" /> Assign a person
            </Button>
          ) : null}
          {percentColumns.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addSetPercent}
            >
              <Plus className="size-3.5" /> Set percent
            </Button>
          ) : null}
          {canWebhook ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addWebhook}
            >
              <Plus className="size-3.5" /> Call a webhook
            </Button>
          ) : null}
        </div>
      </fieldset>

      <div className="bg-popover sticky bottom-0 z-10 flex flex-wrap justify-end gap-2 border-t py-3">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={!valid}>
          Save
        </Button>
      </div>
    </div>
  );
}
