"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Kicker } from "@/components/ui/kicker";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, CheckCircle, AlertCircle } from "lucide-react";
import { FEEDBACK_STATUSES } from "@/lib/validations/feedback";
import type { AdminUpdateFeedbackInput } from "@/lib/validations/feedback";
import type { ActionResult } from "@/lib/actions/result";
import type { Tables } from "@/types/database.types";
import { cn } from "@/lib/utils";
import { useFieldStatus } from "@/components/ui/field-status";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";
import {
  STATUS_BG,
  statusToneClasses,
  type StatusColor,
} from "@/components/ui/status-pill";

type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: "New",
  triaged: "Triaged",
  planned: "Planned",
  in_progress: "In progress",
  resolved: "Resolved",
  declined: "Declined",
};

// Feedback triage states on the sanctioned status palette. statusToneClasses
// derives AA-legible text per fill (was a hardcoded `text-white`, which fails
// on the pale orange/green/teal fills in dark mode).
const STATUS_TONE: Record<FeedbackStatus, StatusColor> = {
  new: "blue",
  triaged: "teal",
  planned: "purple",
  in_progress: "orange",
  resolved: "green",
  declined: "gray",
};

const KIND_LABELS: Record<string, string> = {
  bug: "Bug",
  feature_request: "Feature request",
};

type Props = {
  row: Tables<"feedback">;
  save: (i: AdminUpdateFeedbackInput) => Promise<ActionResult>;
};

export function AdminFeedbackDetail({ row, save }: Props) {
  const [status, setStatus] = useState<FeedbackStatus>(
    row.status as FeedbackStatus,
  );
  const [adminResponse, setAdminResponse] = useState(row.admin_response ?? "");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Save outcome is a whole-panel result (status picker + response together),
  // so it gets the live-region half of the field helper — `messageProps` onto
  // the existing icon+text rows — and no `controlProps`: there is no single
  // control it describes.
  const savedStatus = useFieldStatus(saved ? "Saved" : null, "success");
  const errorStatus = useFieldStatus(saveError);
  // Save disables itself while the request is in flight, dropping focus to
  // <body>; this panel never unmounts, so focus comes back to the button.
  const saveRef = useRestoreFocusAfterPending<HTMLButtonElement>(pending);

  async function handleSave() {
    setPending(true);
    setSaved(false);
    setSaveError(null);
    const result = await save({
      id: row.id,
      status,
      adminResponse: adminResponse || undefined,
    });
    setPending(false);
    if (result.ok) {
      setSaved(true);
    } else {
      setSaveError(result.error);
    }
  }

  return (
    <div className="space-y-8 wrap-anywhere">
      {/* Report header */}
      <div className="bg-surface rounded-lg border p-6">
        <div className="mb-1 flex items-center gap-2">
          <Kicker className="text-muted-foreground">
            {KIND_LABELS[row.kind] ?? row.kind}
          </Kicker>
          <span className="text-muted-foreground text-xs">·</span>
          <span className="text-muted-foreground text-xs">
            {new Date(row.created_at).toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </span>
        </div>
        <h2 className="text-foreground text-lg font-semibold">{row.title}</h2>
        <p className="text-muted-foreground mt-3 text-sm leading-relaxed whitespace-pre-wrap">
          {row.body}
        </p>
      </div>

      {/* Triage controls */}
      <div className="bg-surface rounded-lg border p-6">
        <h3 className="text-foreground mb-4 text-sm font-semibold">Triage</h3>

        {/* Status picker */}
        <div className="mb-4">
          <label className="text-muted-foreground mb-1.5 block text-xs font-medium">
            Status
          </label>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
                  statusToneClasses(STATUS_TONE[status], "solid"),
                )}
                aria-label="Change status"
              >
                {STATUS_LABELS[status]}
                <ChevronDown className="size-3.5 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              {FEEDBACK_STATUSES.map((s) => (
                <DropdownMenuItem
                  key={s}
                  onSelect={() => setStatus(s)}
                  className={cn(
                    "flex items-center gap-2",
                    s === status && "font-medium",
                  )}
                >
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      STATUS_BG[STATUS_TONE[s]],
                    )}
                  />
                  {STATUS_LABELS[s]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Response textarea */}
        <div className="mb-5">
          <label
            htmlFor="admin-response"
            className="text-muted-foreground mb-1.5 block text-xs font-medium"
          >
            Public response{" "}
            <span className="font-normal opacity-70">
              (visible to submitter)
            </span>
          </label>
          <Textarea
            id="admin-response"
            placeholder="Public response…"
            value={adminResponse}
            onChange={(e) => setAdminResponse(e.target.value)}
            rows={4}
            className="resize-none text-sm"
          />
        </div>

        {/* Save button + feedback */}
        <div className="flex items-center gap-3">
          <Button
            ref={saveRef}
            onClick={handleSave}
            disabled={pending}
            size="sm"
          >
            {pending ? "Saving…" : "Save"}
          </Button>
          {saved && (
            <span
              {...savedStatus.messageProps}
              className="text-muted-foreground flex items-center gap-1 text-xs"
            >
              <CheckCircle className="text-status-green size-3.5" />
              Saved
            </span>
          )}
          {saveError && (
            <span
              {...errorStatus.messageProps}
              className="text-destructive flex items-center gap-1 text-xs"
            >
              <AlertCircle className="size-3.5" />
              {saveError}
            </span>
          )}
        </div>
      </div>

      {/* Previous response (if any was already saved) */}
      {row.admin_response && (
        <div className="bg-surface rounded-lg border p-6">
          <Kicker className="text-muted-foreground mb-1 block">
            Previous response
          </Kicker>
          <p className="text-foreground text-sm leading-relaxed whitespace-pre-wrap">
            {row.admin_response}
          </p>
          {row.responded_at && (
            <p className="text-muted-foreground mt-2 text-xs">
              {new Date(row.responded_at).toLocaleDateString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
