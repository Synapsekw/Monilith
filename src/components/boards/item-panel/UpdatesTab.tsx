"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Kicker } from "@/components/ui/kicker";
import { MonoIdentity } from "@/components/mono/MonoChip";
import { RevealOnHover } from "@/components/ui/reveal-on-hover";
import {
  MentionTextarea,
  type DraftMention,
} from "@/components/boards/item-panel/MentionTextarea";
import { DateTime } from "@/components/datetime/date-time";
import { ThreadSummary } from "@/components/ai/summarize/ThreadSummary";
import { mentionName, type MentionTarget } from "@/lib/collaboration/mentions";
import type { UpdatesCache } from "@/lib/collaboration/cache";
import type { Member } from "@/lib/collaboration/activity";
import type { MentionTargetInput } from "@/lib/validations/collaboration-actions";
import { postedMentions } from "@/lib/collaboration/mention-ranges";
import { MentionText } from "./MentionText";
import { cn } from "@/lib/utils";

function scrollToLinkedUpdate(element: HTMLLIElement | null) {
  element?.scrollIntoView({ block: "center" });
}

/**
 * The agent marker `postAgentReply` writes into an agent-authored update's
 * `body`.
 *
 * Read for ATTRIBUTION only. An agent's reply is authored by the platform bot,
 * which is not an org member, so without this the author line falls through to
 * the "Someone" default — and "Someone" is exactly the ambiguity an agent
 * comment must not have. Absent (and the badge simply not rendered) on every
 * human comment and on every comment written before this shipped.
 */
function agentAuthor(
  body: unknown,
): { name: string; handle: string } | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const marker = (body as { agent?: unknown }).agent;
  if (typeof marker !== "object" || marker === null) return undefined;
  const { name, handle } = marker as { name?: unknown; handle?: unknown };
  if (typeof name !== "string" || typeof handle !== "string") return undefined;
  return { name, handle };
}

export function UpdatesTab({
  itemId,
  targetUpdateId,
  cache,
  isError = false,
  members,
  canEdit = true,
  currentUserId,
  onAdd,
  onDelete,
}: {
  itemId: string;
  targetUpdateId?: string | null;
  /**
   * False for view-only access. Mirrors the item_updates RLS, no new rule:
   * posting needs edit on the board, so the composer is not rendered; deleting
   * is allowed to the author or an editor, so a viewer keeps Delete only on
   * updates they wrote themselves.
   */
  canEdit?: boolean;
  /** The signed-in user — decides which updates a viewer may delete. */
  currentUserId?: string;
  cache: UpdatesCache | undefined;
  isError?: boolean;
  members: readonly Member[];
  onAdd: (text: string, mentions: MentionTargetInput[]) => void;
  onDelete: (updateId: string) => void;
}) {
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<DraftMention[]>([]);
  const [open, setOpen] = useState(false);
  const threadIsEmpty = !cache || cache.updates.length === 0;

  const identities = useMemo(
    () =>
      members.map((m): MentionTarget & { mentionable: boolean } =>
        m.mono
          ? {
              kind: "mono",
              userId: m.userId,
              name: m.fullName ?? "Mono",
              ownerName: m.mono.ownerName,
              color: m.mono.color,
              mentionable: m.mentionable !== false && m.mono.directable,
            }
          : {
              kind: "user",
              userId: m.userId,
              fullName: m.fullName,
              email: m.email,
              avatarUrl: m.avatarUrl,
              mentionable: m.mentionable !== false,
            },
      ),
    [members],
  );
  const targets = useMemo(
    () => identities.filter((t) => t.mentionable),
    [identities],
  );
  const posts = useMemo(
    () =>
      cache?.updates.map((u) => ({
        update: u,
        spans: postedMentions(u.body_text, u.body, identities),
      })),
    [cache, identities],
  );

  function reset() {
    setText("");
    setMentions([]);
    setOpen(false);
  }

  function submit() {
    const t = text.trim();
    if (!t) return;
    // Keep each selected occurrence while editing, then send each identity
    // once. Manually typed text never creates a notification.
    const present = new Map<string, MentionTargetInput>();
    for (const { kind, userId, label, start } of mentions) {
      if (
        text.startsWith(label, start) &&
        targets.some(
          (target) => target.kind === kind && target.userId === userId,
        )
      ) {
        present.set(kind + ":" + userId, { kind, userId, label });
      }
    }
    onAdd(t, [...present.values()]);
    reset();
  }

  return (
    <div className="flex flex-col gap-4">
      {!canEdit ? null : !open ? (
        <Button
          variant="outline"
          className="text-muted-foreground w-full justify-start font-normal"
          onClick={() => setOpen(true)}
        >
          Write an update
        </Button>
      ) : (
        <MentionTextarea
          value={text}
          mentions={mentions}
          targets={targets}
          onChange={(t, next) => {
            setText(t);
            setMentions(next);
          }}
        >
          <Button size="sm" onClick={submit}>
            Update
          </Button>
          <Button size="sm" variant="ghost" onClick={reset}>
            Cancel
          </Button>
        </MentionTextarea>
      )}

      <ThreadSummary itemId={itemId} disabled={threadIsEmpty} />

      {isError ? (
        <EmptyState variant="inline">
          Couldn&apos;t load updates. Reopen the item to try again.
        </EmptyState>
      ) : threadIsEmpty ? (
        <EmptyState variant="inline">
          {canEdit
            ? "No updates yet. Write the first one above."
            : "No updates yet."}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {posts?.map(({ update: u, spans }) => {
            const linked = u.id === targetUpdateId;
            const bot = agentAuthor(u.body);
            return (
              <li
                key={u.id}
                ref={linked ? scrollToLinkedUpdate : undefined}
                aria-label={linked ? "Linked update" : undefined}
                className={cn(
                  "group bg-surface-muted card-lift border-border hover:border-border-bright rounded-lg border p-3.5 text-sm",
                  linked && "ring-primary ring-2 ring-inset",
                )}
              >
                <div className="text-muted-foreground mb-1 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2">
                    {(() => {
                      const author = members.find(
                        (m) => m.userId === u.author_id,
                      );
                      if (!bot && author?.mono)
                        return (
                          <MonoIdentity
                            name={author.fullName ?? "Mono"}
                            color={author.mono.color}
                            ownerName={author.mono.ownerName}
                            size={18}
                          />
                        );
                      return (
                        <span className="text-foreground font-extrabold">
                          {bot?.name ??
                            (author ? mentionName(author) : "Someone")}
                        </span>
                      );
                    })()}
                    {bot && (
                      <Kicker
                        size="xs"
                        className="border-border rounded border px-1"
                      >
                        Agent
                      </Kicker>
                    )}
                    <Kicker size="xs">
                      <DateTime value={u.created_at} />
                    </Kicker>
                  </span>
                  {(canEdit || u.author_id === currentUserId) && (
                    <RevealOnHover>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onDelete(u.id)}
                        aria-label="Delete update"
                      >
                        Delete
                      </Button>
                    </RevealOnHover>
                  )}
                </div>
                <p className="whitespace-pre-wrap">
                  <MentionText text={u.body_text} spans={spans} />
                </p>
                {u.edited_at && (
                  <span className="text-muted-foreground text-xs">
                    (edited)
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
