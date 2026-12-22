"use client";

import { AtSign, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUpdateIndicator } from "@/lib/collaboration/update-indicators";

export function openItemUpdates(itemId: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("item", itemId);
  url.searchParams.delete("update");
  window.history.pushState({}, "", url);
}

/** Reuses the existing name cell. Compact labels are already interactive
 * parents (e.g. a calendar event), so never nest a button inside them. */
export function UpdateIndicator({
  itemId,
  name,
  compact = false,
}: {
  itemId: string;
  name: string;
  compact?: boolean;
}) {
  const summary = useUpdateIndicator(itemId);
  if (!summary) return null;
  const { unread, mentioned } = summary;
  const count = unread > 99 ? "99+" : String(unread);
  const description = unread
    ? count +
      " unread update" +
      (unread === 1 ? "" : "s") +
      (mentioned ? ", you were mentioned" : "")
    : "all updates read";
  const Icon = mentioned ? AtSign : MessageSquare;
  const mark = (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-0.5 rounded-sm font-medium tabular-nums",
        compact ? "text-3xs h-4 px-1" : "text-2xs h-5 px-1",
        mentioned
          ? "bg-primary text-primary-foreground"
          : unread
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground",
      )}
    >
      <Icon aria-hidden className={compact ? "size-3" : "size-3.5"} />
      {unread > 0 ? count : null}
    </span>
  );
  return compact ? (
    <span
      role="img"
      className="inline-flex shrink-0"
      title={description}
      aria-label={description}
    >
      {mark}
    </span>
  ) : (
    <button
      type="button"
      data-update-badge=""
      aria-label={name + ", " + description}
      title={description}
      className="hover:bg-state-hover focus-visible:ring-ring mr-1 inline-flex h-6 w-11 shrink-0 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset pointer-coarse:h-11"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        openItemUpdates(itemId);
      }}
    >
      {mark}
    </button>
  );
}
