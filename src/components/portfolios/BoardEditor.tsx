"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PLAN_HEALTH } from "@/components/planning/health";
import { PlanningField } from "@/components/planning/fields";
import { useSavedFields } from "@/components/planning/use-saved-fields";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { attempt } from "@/lib/actions/attempt";
import { updatePortfolioPlacement } from "@/lib/portfolios/actions";
import { automaticHealth } from "@/lib/portfolios/view";
import { memberLabel, UNKNOWN_MEMBER } from "@/lib/ui/member-label";
import type {
  PortfolioHealth,
  PortfolioPriority,
  PortfolioRow,
  RowOwner,
} from "@/lib/portfolios/types";
import { BoardDoneRule } from "./BoardDoneRule";
import { boardName, PRIORITY_LABEL } from "./words";

type Patch = Omit<
  Parameters<typeof updatePortfolioPlacement>[0],
  "placementId" | "portfolioId"
>;
type Field = "health" | "note" | "owner" | "priority" | "budget";
type Choices = Pick<
  PortfolioRow,
  "healthOverride" | "ownerUserId" | "priority"
>;

const HEALTH_CHOICES: PortfolioHealth[] = ["on_track", "at_risk", "off_track"];

/** The fields of one placement. Each saves when it is left or chosen, only if
 *  it changed, and shows its own error. */
export function BoardEditor({
  portfolioId,
  row,
  members,
}: {
  portfolioId: string;
  row: PortfolioRow;
  members: RowOwner[];
}) {
  const [note, setNote] = useState(row.statusNote ?? "");
  const [budget, setBudget] = useState(row.budget?.toString() ?? "");
  // What was just chosen, until the saved page arrives with it.
  const [chosen, setChosen] = useState<Partial<Choices>>({});
  const [savedRow, setSavedRow] = useState(row);
  if (row !== savedRow) {
    setSavedRow(row);
    setChosen({});
  }
  const now = { ...row, ...chosen };
  const [error, setError] = useState<{ field: Field; text: string } | null>(
    null,
  );
  const status = useFieldStatus(error?.text);
  const { mounted, edited, left } = useSavedFields<"note" | "budget">(
    (field, unreadable) => {
      if (unreadable) refuse(field, "Enter a number.");
      else if (field === "note") commitNote();
      else commitBudget();
    },
  );

  const errorProps = (field: Field) =>
    error?.field === field
      ? status.controlProps
      : { "aria-describedby": undefined, "aria-invalid": undefined };
  const errorText = (...fields: Field[]) =>
    error && fields.includes(error.field) ? (
      <FieldStatus field={status} />
    ) : null;

  /** The field was left with a value that is not sent. */
  function refuse(field: Field, text: string) {
    if (mounted.current) setError({ field, text });
    else toast.error(`"${boardName(row)}" was not saved. ${text}`);
  }
  async function save(field: Field, patch: Patch, putBack: () => void) {
    setError(null);
    const res = await attempt(
      updatePortfolioPlacement({
        placementId: row.id,
        portfolioId,
        ...patch,
      }),
    );
    if (res.ok) return;
    if (!mounted.current) {
      // The panel closed while saving; the field that could show this is gone.
      refuse(field, res.error);
      return;
    }
    putBack();
    setError({ field, text: res.error });
  }
  function choose(field: Field, patch: Partial<Choices>) {
    setChosen((c) => ({ ...c, ...patch }));
    void save(field, patch, () =>
      setChosen((c) =>
        Object.fromEntries(Object.entries(c).filter(([k]) => !(k in patch))),
      ),
    );
  }
  function commitNote() {
    const next = note.trim() || null;
    if (next !== row.statusNote)
      void save("note", { statusNote: next }, () =>
        setNote(row.statusNote ?? ""),
      );
  }
  function commitBudget() {
    const next = budget.trim() === "" ? null : Number(budget);
    if (next !== null && !(next >= 0)) {
      refuse("budget", "Enter 0 or more.");
      return;
    }
    if (next !== row.budget)
      void save("budget", { budget: next }, () =>
        setBudget(row.budget?.toString() ?? ""),
      );
    else if (error?.field === "budget") setError(null);
  }

  const auto = automaticHealth(row);
  const ownerListed = members.some((m) => m.userId === now.ownerUserId);
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <PlanningField
          id="board-health"
          label="Health"
          hint={
            now.healthOverride
              ? "Set by hand. Choose Automatic to follow pace again."
              : "Follows pace and overdue items."
          }
        >
          <Select
            id="board-health"
            {...errorProps("health")}
            value={now.healthOverride ?? ""}
            onChange={(e) =>
              choose("health", {
                healthOverride: (e.target.value || null) as PortfolioHealth,
              })
            }
          >
            <option value="">
              Automatic (
              {auto ? PLAN_HEALTH[auto].label.toLowerCase() : "no data yet"})
            </option>
            {HEALTH_CHOICES.map((h) => (
              <option key={h} value={h}>
                {PLAN_HEALTH[h].label}
              </option>
            ))}
          </Select>
        </PlanningField>
        {errorText("health")}
      </div>
      <div className="flex flex-col gap-1.5">
        <PlanningField id="board-note" label="Status note">
          <Textarea
            id="board-note"
            rows={3}
            maxLength={280}
            placeholder="What should others know?"
            {...errorProps("note")}
            value={note}
            onChange={(e) => {
              edited("note", e.target);
              setNote(e.target.value);
            }}
            onBlur={(e) => left("note", e.target)}
          />
        </PlanningField>
        {errorText("note")}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-2 gap-3">
          <PlanningField id="board-owner" label="Owner">
            <Select
              id="board-owner"
              {...errorProps("owner")}
              value={now.ownerUserId ?? ""}
              onChange={(e) =>
                choose("owner", { ownerUserId: e.target.value || null })
              }
            >
              <option value="">No owner</option>
              {now.ownerUserId && !ownerListed ? (
                <option value={now.ownerUserId}>
                  {row.owner ? memberLabel(row.owner) : UNKNOWN_MEMBER}
                </option>
              ) : null}
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {memberLabel(m)}
                </option>
              ))}
            </Select>
          </PlanningField>
          <PlanningField id="board-priority" label="Priority">
            <Select
              id="board-priority"
              {...errorProps("priority")}
              value={now.priority ?? ""}
              onChange={(e) =>
                choose("priority", {
                  priority: (e.target.value || null) as PortfolioPriority,
                })
              }
            >
              <option value="">None</option>
              {(Object.keys(PRIORITY_LABEL) as PortfolioPriority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </Select>
          </PlanningField>
          <PlanningField id="board-budget" label="Budget">
            <Input
              id="board-budget"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              className="pointer-coarse:h-11"
              placeholder="None"
              {...errorProps("budget")}
              value={budget}
              onChange={(e) => {
                edited("budget", e.target);
                setBudget(e.target.value);
              }}
              onBlur={(e) => left("budget", e.target)}
            />
          </PlanningField>
        </div>
        {errorText("owner", "priority", "budget")}
      </div>
      {row.readable ? (
        <BoardDoneRule portfolioId={portfolioId} row={row} />
      ) : null}
    </>
  );
}
