import type { ReactNode } from "react";
import type { MentionSpan } from "@/lib/collaboration/mention-ranges";

/** A shared, metric-preserving highlight for the composer mirror and posts. */
export function MentionText({
  text,
  spans,
}: {
  text: string;
  spans: readonly MentionSpan[];
}) {
  let cursor = 0;
  const parts: ReactNode[] = [];
  for (const { start, label, display } of spans) {
    parts.push(
      text.slice(cursor, start),
      <span key={start} className="bg-primary/15 text-primary rounded-sm">
        {display ?? label}
      </span>,
    );
    cursor = start + label.length;
  }
  return [...parts, text.slice(cursor)];
}
