"use client";

import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AtSign, CornerDownLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MemberAvatar } from "@/components/boards/cells/member-avatar";
import { MonoIdentity } from "@/components/mono/MonoChip";
import { cn } from "@/lib/utils";
import {
  activeMentionQuery,
  applyMention,
  mentionLabel,
  type MentionTarget,
} from "@/lib/collaboration/mentions";
import {
  editedMentions,
  type DraftMention,
} from "@/lib/collaboration/mention-ranges";
import { MentionText } from "./MentionText";

export type { DraftMention };

function queryAt(
  value: string,
  caret: number,
  mentions: readonly DraftMention[],
) {
  const query = activeMentionQuery(value, caret);
  return query && !mentions.some((m) => m.start === query.start) ? query : null;
}

export function MentionTextarea({
  value,
  mentions,
  targets,
  onChange,
  children,
}: {
  value: string;
  mentions: readonly DraftMention[];
  /** The board roster is already loaded. Typing and picking stay local. */
  targets: readonly MentionTarget[];
  onChange: (text: string, mentions: DraftMention[]) => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const pendingCaret = useRef<number | null>(value.length);
  const activeOption = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const [candidate, setQuery] = useState(() =>
    queryAt(value, value.length, mentions),
  );
  const [index, setIndex] = useState(0);
  const options = useMemo(() => {
    const counts = new Map<string, number>();
    const rows = targets.map((target) => {
      const label = mentionLabel(target);
      const name = label.slice(1).toLowerCase();
      counts.set(name, (counts.get(name) ?? 0) + 1);
      return { target, label, name };
    });
    return rows.map((row) => ({
      ...row,
      duplicate: (counts.get(row.name) ?? 0) > 1,
    }));
  }, [targets]);

  const search = candidate?.query.toLowerCase() ?? "";
  const suggestions = candidate
    ? options.filter(
        ({ name, target }) =>
          name.includes(search) ||
          (target.kind === "user" &&
            target.email?.toLowerCase().includes(search)),
      )
    : [];
  // Spaces may continue a full name. Don't consume a whole sentence as a
  // query once the user has moved on to unrelated words.
  const query = search.includes(" ") && !suggestions.length ? null : candidate;
  const selected = index < suggestions.length ? index : 0;

  useLayoutEffect(() => {
    const field = ref.current;
    if (field && pendingCaret.current !== null) {
      const caret = pendingCaret.current;
      pendingCaret.current = null;
      field.focus({ preventScroll: true });
      field.setSelectionRange(caret, caret);
    }
    if (field && mirror.current) mirror.current.scrollTop = field.scrollTop;
  }, [value, query]);

  useLayoutEffect(() => {
    activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [selected, query]);

  function trackSelection(field: HTMLTextAreaElement) {
    setQuery(
      field.selectionStart === field.selectionEnd
        ? queryAt(field.value, field.selectionStart, mentions)
        : null,
    );
    setIndex(0);
  }

  function change(text: string, caret: number, added?: DraftMention) {
    const next = editedMentions(value, text, caret, mentions);
    if (added) {
      next.push(added);
      next.sort((a, b) => a.start - b.start);
    }
    onChange(text, next);
    setIndex(0);
    setQuery(queryAt(text, caret, next));
  }

  function choose(target: MentionTarget) {
    if (!query) return;
    const end = query.start + 1 + query.query.length;
    const { text, caret } = applyMention(value, end, target);
    pendingCaret.current = caret;
    change(text, caret, {
      kind: target.kind,
      userId: target.userId,
      label: mentionLabel(target),
      start: query.start,
    });
  }

  function insertAt() {
    const field = ref.current;
    if (!field) return;
    const left = query?.start ?? field.selectionStart;
    const right = query
      ? query.start + 1 + query.query.length
      : field.selectionEnd;
    const head = value.slice(0, left);
    const prefix = head + (head && !/\s$/.test(head) ? " @" : "@");
    pendingCaret.current = prefix.length;
    change(prefix + value.slice(right), prefix.length);
  }

  return (
    <div className="relative">
      <div className="relative">
        {mentions.length > 0 && (
          <div
            aria-hidden="true"
            ref={mirror}
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg border border-transparent px-2.5 py-2 text-base [overflow-wrap:break-word] whitespace-pre-wrap md:text-sm forced-colors:hidden"
          >
            <MentionText text={value} spans={mentions} />
            {"\u200b"}
          </div>
        )}
        <Textarea
          ref={ref}
          value={value}
          rows={3}
          autoFocus
          aria-label="Write an update"
          placeholder="Write an update… Use @ to mention"
          aria-autocomplete="list"
          aria-controls={query ? listId : undefined}
          aria-activedescendant={
            suggestions.length ? listId + "-" + selected : undefined
          }
          className={cn(
            "relative max-h-52",
            mentions.length > 0 &&
              "caret-foreground selection:text-foreground forced-colors:text-foreground text-transparent transition-none",
          )}
          onScroll={(e) => {
            if (mirror.current)
              mirror.current.scrollTop = e.currentTarget.scrollTop;
          }}
          onChange={(e) =>
            change(e.currentTarget.value, e.currentTarget.selectionStart)
          }
          onSelect={(e) => trackSelection(e.currentTarget)}
          onClick={(e) => trackSelection(e.currentTarget)}
          onBlur={() => setQuery(null)}
          onKeyDown={(e) => {
            if (!query || e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setQuery(null);
              return;
            }
            if (
              !suggestions.length ||
              e.shiftKey ||
              e.ctrlKey ||
              e.metaKey ||
              e.altKey
            )
              return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setIndex(
                (selected +
                  (e.key === "ArrowDown" ? 1 : -1) +
                  suggestions.length) %
                  suggestions.length,
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(suggestions[selected].target);
            }
          }}
        />
      </div>
      <div className="mt-2 flex items-center gap-2">
        {children}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Mention a board member"
          title="Mention a board member"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insertAt}
        >
          <AtSign />
        </Button>
      </div>
      {query && (
        <div className="bg-surface border-border shadow-panel absolute z-50 mt-1 w-full rounded-lg border">
          <div
            id={listId}
            role="listbox"
            aria-label="Board members"
            className="max-h-[min(16rem,35dvh)] overflow-y-auto overscroll-contain p-1"
            onMouseDown={(e) => e.preventDefault()}
          >
            {suggestions.map(({ target: t, label, duplicate }, i) => (
              <button
                key={t.kind + ":" + t.userId}
                ref={i === selected ? activeOption : null}
                id={listId + "-" + i}
                type="button"
                role="option"
                aria-selected={i === selected}
                tabIndex={-1}
                className="hover:bg-state-hover aria-selected:bg-state-selected flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm pointer-coarse:min-h-11"
                onClick={() => choose(t)}
              >
                {t.kind === "mono" ? (
                  <MonoIdentity
                    name={t.name}
                    color={t.color}
                    ownerName={t.ownerName}
                    size={18}
                    showOwner={false}
                  />
                ) : (
                  <>
                    <span aria-hidden="true" className="shrink-0">
                      <MemberAvatar
                        userId={t.userId}
                        name={
                          t.fullName?.trim() ||
                          label.slice(1).replace(/[._+-]+/g, " ")
                        }
                        avatarUrl={t.avatarUrl ?? null}
                      />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{label}</span>
                      {t.email && (!t.fullName?.trim() || duplicate) && (
                        <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                          {t.email}
                        </span>
                      )}
                    </span>
                  </>
                )}
                {i === selected && (
                  <CornerDownLeft
                    className="text-muted-foreground ml-auto size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            ))}
          </div>
          {!suggestions.length && (
            <p
              role="status"
              className="text-muted-foreground px-3 pb-3 text-sm"
            >
              No matching board members.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
