"use client";

import {
  useMemo,
  useState,
  useTransition,
  type TransitionStartFunction,
} from "react";

import { updateBoardWorkSettings } from "@/lib/boards/actions/work-settings";
import {
  guessDueColumn,
  guessOwnerColumn,
  guessStartColumn,
  guessStatusColumn,
  guessSupportColumn,
  isOwnerGuessAmbiguous,
  looksDoneLabel,
  resolveWorkRule,
} from "@/lib/boards/work-guess";
import {
  previewWorkRoles,
  type WorkPreviewData,
  type WorkRolesPreview,
} from "@/lib/boards/work-preview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const SELECT_CLASS =
  "border-input bg-transparent focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm transition-colors outline-none focus-visible:ring-3 disabled:opacity-50 dark:bg-input/30";

export type WorkTrackingColumn = {
  id: string;
  name: string;
  kind: string;
  position: number;
  settings: unknown;
  created_at?: string;
};

export type WorkTrackingSettings = {
  statusColumnId: string | null;
  doneOptionIds: string[] | null;
  dueColumnId: string | null;
  ownerColumnId: string | null;
  supportColumnId: string | null;
  startColumnId: string | null;
};

type Option = { id: string; label: string; color?: string };

function optionsOf(column: WorkTrackingColumn | undefined): Option[] {
  const raw = (column?.settings as { options?: unknown } | null)?.options;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (o): o is Option =>
        !!o && typeof o.id === "string" && typeof o.label === "string",
    )
    .map((o) => ({ id: o.id, label: o.label, color: o.color }));
}

function guessedDoneOptions(column: WorkTrackingColumn | undefined): Option[] {
  return optionsOf(column).filter((o) => looksDoneLabel(o.label));
}

function GuessedDonePreview({
  options,
  className,
}: {
  options: Option[];
  className: string;
}) {
  return (
    <p className={cn("text-muted-foreground", className)}>
      {options.length > 0
        ? `Currently treated as done: ${options.map((o) => o.label).join(", ")}`
        : "No option looks like done yet, so every item counts as open."}
    </p>
  );
}

function byPosition(kind: string, columns: WorkTrackingColumn[]) {
  return columns
    .filter((c) => c.kind === kind)
    .sort((a, b) => a.position - b.position);
}

/** One role select: "Automatic (guess)", then every column of the kind. */
function RoleColumnSelect({
  id,
  label,
  value,
  onChange,
  columns,
  automatic,
  takenId,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  columns: WorkTrackingColumn[];
  /** What "Automatic" resolves to, in words. */
  automatic: string;
  /** A column already used for the paired role; shown but not selectable. */
  takenId: string | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className={SELECT_CLASS}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Automatic ({automatic})</option>
        {columns.map((c) => (
          <option key={c.id} value={c.id} disabled={c.id === takenId}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** What the current choice means for this board's items, before Save. */
function RolesPreview({ preview }: { preview: WorkRolesPreview }) {
  const { total, owned, supportOnly, startAfterDue } = preview;
  const one = (n: number, single: string, many: string) =>
    n === 1 ? single : many;
  return (
    <div
      aria-live="polite"
      className="text-muted-foreground bg-surface-muted flex flex-col gap-1 rounded-lg border px-3 py-2 text-xs"
    >
      <p>
        {`${owned} of ${total} ${one(total, "item", "items")} ${one(owned, "has", "have")} an owner.`}
      </p>
      {supportOnly > 0 ? (
        <p>
          {one(
            supportOnly,
            "1 item only has someone supporting, so it counts as having no owner.",
            `${supportOnly} items only have someone supporting, so they count as having no owner.`,
          )}
        </p>
      ) : null}
      {startAfterDue > 0 ? (
        <p>
          {one(
            startAfterDue,
            "1 item starts after it is due, so Workload ignores its start.",
            `${startAfterDue} items start after they are due, so Workload ignores their start.`,
          )}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Work tracking (spec 4.2): which column is the status, which of its options
 * mean done, who owns and supports an item, and when it starts and is due.
 * "Automatic" leaves a setting null so every screen falls back to the live
 * guess. The Server
 * Action re-validates everything; this dialog only offers sensible choices.
 */
export function WorkTrackingDialog({
  open,
  onOpenChange,
  boardId,
  columns,
  current,
  onSaved,
  getPreviewData,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boardId: string;
  /** All columns of the board. */
  columns: WorkTrackingColumn[];
  current: WorkTrackingSettings;
  /** Called with the values that were just saved, before the dialog closes. */
  onSaved?: (saved: WorkTrackingSettings) => void;
  /** The board's loaded items and cells, read once each time the dialog opens. */
  getPreviewData?: () => WorkPreviewData | null;
}) {
  const [isPending, startTransition] = useTransition();
  return (
    // While a save is in flight, Escape / outside click / the close button must
    // not dismiss the dialog, or a failure message would be dropped unseen.
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isPending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        showCloseButton={!isPending}
      >
        {/* Radix unmounts the content when closed, so the form re-seeds from
            `current` on every open and abandoned edits are discarded. */}
        <WorkTrackingForm
          boardId={boardId}
          columns={columns}
          current={current}
          onSaved={onSaved}
          getPreviewData={getPreviewData}
          onOpenChange={onOpenChange}
          isPending={isPending}
          startTransition={startTransition}
        />
      </DialogContent>
    </Dialog>
  );
}

function WorkTrackingForm({
  boardId,
  columns,
  current,
  onSaved,
  getPreviewData,
  onOpenChange,
  isPending,
  startTransition,
}: {
  boardId: string;
  columns: WorkTrackingColumn[];
  current: WorkTrackingSettings;
  onSaved?: (saved: WorkTrackingSettings) => void;
  getPreviewData?: () => WorkPreviewData | null;
  /** The unguarded close, used once a save has succeeded. */
  onOpenChange: (open: boolean) => void;
  isPending: boolean;
  startTransition: TransitionStartFunction;
}) {
  const statusColumns = byPosition("status", columns);
  const dateColumns = byPosition("date", columns);
  const peopleColumns = byPosition("people", columns);
  const known = (options: WorkTrackingColumn[], id: string | null) =>
    options.some((c) => c.id === id) ? (id as string) : "";

  const [statusId, setStatusId] = useState(() =>
    statusColumns.some((c) => c.id === current.statusColumnId)
      ? (current.statusColumnId as string)
      : "",
  );
  const [doneIds, setDoneIds] = useState<string[]>(() => {
    const col = statusColumns.find((c) => c.id === current.statusColumnId);
    const known = new Set(optionsOf(col).map((o) => o.id));
    return (current.doneOptionIds ?? []).filter((id) => known.has(id));
  });
  const [dueId, setDueId] = useState(() =>
    known(dateColumns, current.dueColumnId),
  );
  const [startId, setStartId] = useState(() =>
    known(dateColumns, current.startColumnId),
  );
  const [ownerId, setOwnerId] = useState(() =>
    known(peopleColumns, current.ownerColumnId),
  );
  const [supportId, setSupportId] = useState(() =>
    known(peopleColumns, current.supportColumnId),
  );
  const [previewData] = useState(() => getPreviewData?.() ?? null);
  const [error, setError] = useState<string | null>(null);

  const chosenStatus = statusColumns.find((c) => c.id === statusId);
  // The same guesses public.item_facts makes, so "Automatic" shows what
  // Today and the assistant will actually use.
  const guessedStatus = guessStatusColumn(columns);
  const guessedDone = guessedDoneOptions(guessedStatus);
  const guessedDue = guessDueColumn(columns);
  const rule = useMemo(
    () =>
      resolveWorkRule(columns, {
        work_due_column_id: dueId || null,
        work_owner_column_id: ownerId || null,
        work_support_column_id: supportId || null,
        work_start_column_id: startId || null,
      }),
    [columns, dueId, ownerId, supportId, startId],
  );
  const preview = useMemo(
    () => (previewData ? previewWorkRoles(previewData, rule) : null),
    [previewData, rule],
  );
  const guessedOwner = guessOwnerColumn(columns, supportId);
  const guessedSupport = guessSupportColumn(columns, rule.ownerColumn?.id);
  const guessedStart = guessStartColumn(columns, dueId);
  const automaticStart =
    guessedStart?.id === rule.dueColumn?.id ? undefined : guessedStart;
  // Only an automatic due date can collide: explicit pairs disable each other.
  const startIsDue = startId !== "" && startId === rule.dueColumn?.id;
  const chooseOwner =
    ownerId === "" && isOwnerGuessAmbiguous(columns, supportId);

  function changeStatus(next: string) {
    setStatusId(next);
    // Done options belong to one status column; never carry them across.
    setDoneIds([]);
  }

  function toggle(optionId: string) {
    setDoneIds((prev) =>
      prev.includes(optionId)
        ? prev.filter((id) => id !== optionId)
        : [...prev, optionId],
    );
  }

  function save() {
    setError(null);
    const saved: WorkTrackingSettings = {
      statusColumnId: statusId || null,
      // None ticked means "use the label guess within this column".
      doneOptionIds: statusId && doneIds.length > 0 ? doneIds : null,
      dueColumnId: dueId || null,
      ownerColumnId: ownerId || null,
      supportColumnId: supportId || null,
      startColumnId: startId || null,
    };
    startTransition(async () => {
      const res = await updateBoardWorkSettings({ boardId, ...saved });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSaved?.(saved);
      onOpenChange(false);
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Work tracking</DialogTitle>
        <DialogDescription>
          Tells every screen which items are done, who is accountable for them
          and when they are due. Reordering columns never changes this.
        </DialogDescription>
      </DialogHeader>

      {statusColumns.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          This board has no status column, so every item counts as open.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="work-status-column">Status column</Label>
            <select
              id="work-status-column"
              className={SELECT_CLASS}
              value={statusId}
              onChange={(e) => changeStatus(e.target.value)}
            >
              <option value="">Automatic ({guessedStatus?.name})</option>
              {statusColumns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm leading-none font-medium">
              Done when status is
            </legend>
            {chosenStatus ? (
              <>
                {optionsOf(chosenStatus).map((o) => {
                  const checked = doneIds.includes(o.id);
                  return (
                    <label
                      key={o.id}
                      className={cn(
                        "hover:bg-state-hover/40 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors pointer-coarse:min-h-11",
                        checked && "bg-accent/50",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="accent-primary size-3.5"
                        checked={checked}
                        onChange={() => toggle(o.id)}
                      />
                      <span
                        aria-hidden
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: o.color }}
                      />
                      {o.label}
                    </label>
                  );
                })}
                <p className="text-muted-foreground text-xs">
                  Leave all unticked to treat options named like Done, Complete
                  or Cancelled as done.
                </p>
                {/* Nothing ticked: the view applies the label guess within
                    the chosen column, so preview it here too. */}
                {doneIds.length === 0 ? (
                  <GuessedDonePreview
                    options={guessedDoneOptions(chosenStatus)}
                    className="text-xs"
                  />
                ) : null}
              </>
            ) : (
              <GuessedDonePreview options={guessedDone} className="text-sm" />
            )}
          </fieldset>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <RoleColumnSelect
          id="work-owner-column"
          label="Owner column"
          value={ownerId}
          onChange={setOwnerId}
          columns={peopleColumns}
          automatic={guessedOwner?.name ?? "none"}
          takenId={supportId || undefined}
        />
        <RoleColumnSelect
          id="work-support-column"
          label="Support column"
          value={supportId}
          onChange={setSupportId}
          columns={peopleColumns}
          automatic={guessedSupport?.name ?? "none"}
          takenId={ownerId || undefined}
        />
        {chooseOwner ? (
          <p className="text-xs sm:col-span-2">
            More than one column could be the owner. Choose the one that says
            who is accountable.
          </p>
        ) : null}
        <RoleColumnSelect
          id="work-start-column"
          label="Start date column"
          value={startId}
          onChange={setStartId}
          columns={dateColumns}
          automatic={automaticStart?.name ?? "none"}
          takenId={dueId || undefined}
        />
        <RoleColumnSelect
          id="work-due-column"
          label="Due date column"
          value={dueId}
          onChange={setDueId}
          columns={dateColumns}
          automatic={guessedDue?.name ?? "no date column"}
          takenId={startId || undefined}
        />
        {startIsDue ? (
          <p role="status" className="text-xs sm:col-span-2">
            {`${rule.dueColumn?.name} is also the due date. Choose a different due date column.`}
          </p>
        ) : null}
      </div>

      {preview && preview.total > 0 ? <RolesPreview preview={preview} /> : null}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => onOpenChange(false)}
        >
          Cancel
        </Button>
        <Button type="button" onClick={save} disabled={isPending || startIsDue}>
          Save
        </Button>
      </DialogFooter>
    </>
  );
}
