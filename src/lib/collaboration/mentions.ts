/** A person, or the author's own Mono (Personal Monos spec §4). */
export type UserMentionTarget = {
  kind: "user";
  userId: string;
  fullName: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};
export type MonoMentionTarget = {
  kind: "mono";
  userId: string;
  name: string;
  ownerName: string | null;
  color: string;
};
export type MentionTarget = UserMentionTarget | MonoMentionTarget;

export function mentionName(
  member: Pick<UserMentionTarget, "fullName" | "email"> & { userId?: string },
): string {
  return (
    member.fullName?.trim() ||
    member.email?.split("@")[0]?.trim() ||
    (member.userId ? "member-" + member.userId.slice(0, 8) : "Someone")
  );
}

/** The text a mention writes into the body, including the leading `@`. */
export function mentionLabel(target: MentionTarget): string {
  return target.kind === "mono" ? `@${target.name}` : `@${mentionName(target)}`;
}

/**
 * Only the author's own Mono may be mentioned (spec §4). The picker already
 * offers no other; this is the server's copy of the rule. In Plan 2A a kept
 * Mono mention wakes nothing: it is stored in `body.mentions` for Plan 2B's
 * inbox trigger, which re-checks ownership.
 */
export function keepOwnMonoMentions<
  M extends { kind: "user" | "mono"; userId: string },
>(mentions: readonly M[], ownMonoIds: readonly string[]): M[] {
  return mentions.filter(
    (m) => m.kind !== "mono" || ownMonoIds.includes(m.userId),
  );
}

/** An explicit @ followed by a name (including spaces) or an email address.
 * The leading boundary keeps ordinary addresses from opening the picker. */
export function activeMentionQuery(
  text: string,
  caret: number,
): { query: string; start: number } | null {
  const head = text.slice(0, caret);
  const match = /(?:^|\s)@([^\s@]+@[^\s@]*|[^\s@]+(?: [^\s@]+)* ?|)$/u.exec(
    head,
  );
  if (!match) return null;
  const query = match[1];
  return { query, start: head.length - query.length - 1 };
}

/** Replace the active @query (from its `start` to the caret) with the target's
 *  `@label ` and return the new text + caret. The caller records the target's
 *  tagged id (`{ kind: "user", userId }`). */
export function applyMention(
  text: string,
  caret: number,
  target: MentionTarget,
): { text: string; caret: number } {
  const active = activeMentionQuery(text, caret);
  const start = active ? active.start : caret;
  const gap = /^[\s.,!?:;)]/u.test(text.slice(caret)) ? "" : " ";
  const label = mentionLabel(target) + gap;
  const next = text.slice(0, start) + label + text.slice(caret);
  return { text: next, caret: start + label.length };
}
