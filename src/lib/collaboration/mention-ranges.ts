import type { Json } from "@/types/database.types";
import type { MentionTargetInput } from "@/lib/validations/collaboration-actions";
import { mentionLabel, type MentionTarget } from "./mentions";

export type MentionSpan = { start: number; label: string; display?: string };
export type DraftMention = MentionTargetInput & {
  start: number;
  label: string;
};

function matches(text: string, start: number, label: string) {
  // Don't link inside email addresses or a longer name/shortcut.
  return (
    text.startsWith(label, start) &&
    !/[\p{L}\p{N}_@]$/u.test(text.slice(0, start)) &&
    !/^(?:[\p{L}\p{M}\p{N}_@]|[.+-][\p{L}\p{N}])/u.test(
      text.slice(start + label.length),
    )
  );
}

/** Anchor the edit's end to the caret. A plain diff cannot tell *which*
 * "@Sam @Sam " was removed when two different people share a name. */
export function editedMentions(
  before: string,
  after: string,
  caret: number,
  mentions: readonly DraftMention[],
): DraftMention[] {
  if (!mentions.length) return [];
  const delta = after.length - before.length;
  const oldEnd = caret - delta;
  // A non-contiguous edit (e.g. wholesale autofill) has no reliable mapping.
  if (oldEnd < 0 || before.slice(oldEnd) !== after.slice(caret)) return [];
  let start = 0;
  while (start < Math.min(oldEnd, caret) && before[start] === after[start])
    start++;
  return mentions.flatMap((m) => {
    if (m.start + m.label.length <= start)
      return matches(after, m.start, m.label) ? [m] : [];
    if (m.start < oldEnd) return [];
    const shifted = m.start + delta;
    return matches(after, shifted, m.label) ? [{ ...m, start: shifted }] : [];
  });
}

/** Older updates stored only ids. Match a known shortcut against that id,
 * never an arbitrary @word. New updates also retain their original label. */
export function postedMentions(
  text: string,
  body: Json,
  targets: readonly MentionTarget[],
): MentionSpan[] {
  if (!text.includes("@")) return [];
  const names = new Set(targets.map(mentionLabel));
  const aliases = new Map<string, MentionTarget | null>();
  const tags =
    body && typeof body === "object" && !Array.isArray(body)
      ? body.mentions
      : null;
  if (Array.isArray(tags)) {
    for (const tag of tags) {
      if (!tag || typeof tag !== "object" || Array.isArray(tag)) continue;
      const target = targets.find(
        (t) => t.kind === tag.kind && t.userId === tag.userId,
      );
      const originals: string[] = [];
      if (typeof tag.label === "string" && tag.label.startsWith("@")) {
        originals.push(tag.label);
      } else if (
        target?.kind === "user" &&
        !text.includes(mentionLabel(target))
      ) {
        const shortcut = target.email?.split("@")[0].trim();
        if (shortcut) originals.push("@" + shortcut);
        if (tags.length === 1 && (!shortcut || !text.includes("@" + shortcut)))
          originals.push("@Someone");
      }
      for (const label of originals) {
        if (label.length < 2) continue;
        const previous = aliases.get(label);
        aliases.set(
          label,
          previous === undefined || previous === target
            ? (target ?? null)
            : null,
        );
      }
    }
  }
  const candidates = [...new Set([...names, ...aliases.keys()])].sort(
    (a, b) => b.length - a.length,
  );
  const spans: MentionSpan[] = [];
  for (let at = text.indexOf("@"); at !== -1; at = text.indexOf("@", at + 1)) {
    const label = candidates.find((candidate) => matches(text, at, candidate));
    if (!label) continue;
    const target = aliases.get(label);
    spans.push({
      start: at,
      label,
      display: target && !names.has(label) ? mentionLabel(target) : label,
    });
    at += label.length - 1;
  }
  return spans;
}
