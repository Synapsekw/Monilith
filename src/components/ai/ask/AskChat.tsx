"use client";

import { consumeAskStart } from "@/lib/ai/ask/start-prompts";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  appendUserMessage,
  createConversation,
  recoverConversation,
} from "@/lib/ai/ask/conversation-actions";
import {
  applyAskProposal,
  cancelAskProposal,
} from "@/lib/ai/ask/proposal-actions";
import { PROPOSAL_FALLBACK_ANSWER } from "@/lib/ai/ask/stream-protocol";
import { useApplyBoardEffects } from "@/lib/boards/use-ai-effects";
import { useResyncBoards } from "@/lib/boards/use-resync-boards";
import { applyBatch, dismissBatch } from "@/lib/assistant/batch-actions";
import type { StagedCall } from "@/lib/assistant/staged";
import type { ValidatedAction } from "@/lib/ai/write/schema";
import { useAskStream } from "./use-ask-stream";
import { MessageList, type UIMessage } from "./MessageList";
import { ThreadHeader } from "./ThreadHeader";
import type { DropState } from "./StreamDropNotice";
import { Composer } from "./Composer";
import type { ChatSurface } from "./surface";
import type { ChatSpeaker } from "./speaker";

/**
 * Client controller for a single chat surface.
 *
 * Data-fetching budget (working agreement #5): sending in an existing thread and
 * streaming tokens are 0-RSC-navigation — token deltas append to client state
 * only. Starting a NEW chat rewrites the URL via `history.pushState` (no RSC
 * re-run). Send / rename / delete are Server Actions; switching to another
 * thread (from the rail) is a legitimate RSC load of *different* data. After a
 * completed turn we `router.refresh()` once so the rail picks up a new
 * auto-title.
 *
 * Phase 2: a turn can end at a confirm card. The `staged` event (the unified
 * runtime's batch; legacy threads carry `proposal`) arrives before the message
 * is persisted, so its calls are stashed and bound to the real
 * `assistantMessageId` at `done`. Approve/Cancel are Server Actions that take
 * only ids — the actions themselves are re-read server-side from the message
 * row through RLS — and their outcome turn is appended to client state, so
 * confirming costs exactly ONE round-trip and zero RSC navigations.
 *
 * A turn is ATOMIC from the user's side (gotcha-62): submit opens the working
 * state immediately and takes the composer with it, and only `done` / `error` /
 * a finished drop-recovery gives it back. Blocking beats cancel-and-restart
 * here because a turn that the client walks away from is not free — it is a
 * paid model call that may still land in `ai_messages` — so the cheap outcome
 * is to never start the second one.
 *
 * A turn's stream can also end ABNORMALLY — no `done`, no `error`, just a dead
 * body (flaky mobile, a dev-server rebuild). That used to render nothing at all
 * while the answer sat persisted server-side (gotcha-61). Now it triggers one
 * automatic `recoverConversation` read — the hard refresh that fixed it, minus
 * the refresh — and, if the turn genuinely hasn't landed yet, a notice the user
 * can retry from.
 *
 * SURFACE-AGNOSTIC. `/ask` owns a whole route, so it rewrites the URL and
 * refreshes the rail; the board dock owns a panel inside someone else's page,
 * where both of those are wrong. The two hardcoded behaviours are therefore
 * injectable (`onStarted`, `onTurnComplete`) and default to the `/ask` ones.
 *
 * Every turn is answered by the org assistant: there is no persona to pick.
 */

export function AskChat({
  conversationId,
  initialMessages,
  boardId,
  folderId,
  title,
  readOnly = false,
  onStarted,
  onTurnComplete,
  surface = "card",
  monoId,
  onTurnStart,
  onTurnEnd,
  onMessagesChange,
  speaker,
  autoSend,
}: {
  conversationId: string | null;
  initialMessages: UIMessage[];
  /** Board this thread belongs to. Set by the dock; absent on /ask. */
  boardId?: string;
  /** Folder this thread belongs to. Set by the command center's Ask button;
   *  absent otherwise. Mutually exclusive with `boardId` — a thread is
   *  scoped to one or the other, never both — and `boardId` wins if a caller
   *  somehow supplies both. */
  folderId?: string;
  /** The thread's title. `/ask` (new chat) passes the static "New chat"; the
   *  existing-conversation page passes the real `ai_conversations.title` (also
   *  via `getConversationHeader`). Absent only for a row whose title read came
   *  back null (never true in practice — every row is created with a title —
   *  but the read degrades rather than throwing), in which case `ThreadHeader`
   *  falls back to a neutral placeholder rather than going titleless. */
  title?: string;
  /** This thread was shared to a board and the viewer does not own it. The
   *  transcript reads; every write affordance — the composer and
   *  Approve/Cancel — is withheld, because RLS scopes all three to the owner
   *  and a control that can only fail is worse than no control. */
  readOnly?: boolean;
  /** Called with the new id instead of rewriting the URL to /ask/<id>. */
  onStarted?: (conversationId: string) => void;
  /** Called instead of router.refresh() when a turn completes. The dock uses
   *  this to update its own thread list; refreshing would re-run the board's
   *  server query for data the client already has (gotcha-09). */
  onTurnComplete?: () => void;
  /** `card` (/ask, default) or `atmosphere` (the board dock, on the wash).
   *  Threaded to `MessageList` and `Composer`; see `surface.ts`. */
  surface?: ChatSurface;
  /** The caller's own Mono: a first send starts a Mono thread (the board
   *  rail's My Mono tab). Mutually exclusive with boardId/folderId. */
  monoId?: string;
  /** Fired when a turn begins (the Mono's `thinking` mood). */
  onTurnStart?: () => void;
  /** Fired when a turn settles on EVERY path, failure included (unlike
   *  `onTurnComplete`, which means "an answer landed"). Pairs with
   *  `onTurnStart` so a caller's busy state can never stick. */
  onTurnEnd?: () => void;
  /** Mirrors the transcript to a parent that outlives this component (the
   *  My Mono tab's store), so remounting it costs no read. */
  onMessagesChange?: (messages: UIMessage[]) => void;
  /** Who is answering, when not the org assistant (the My Mono tab). */
  speaker?: ChatSpeaker;
  /** A message to send once, on mount, as the first turn of a NEW chat (e.g.
   *  the My Work "Ask about my day" link). Ignored for an existing thread, and
   *  inert unless the link armed the one-shot token (`armAskStart`). */
  autoSend?: string;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<UIMessage[]>(initialMessages);
  useEffect(() => {
    onMessagesChange?.(messages);
  }, [messages, onMessagesChange]);
  const [streamText, setStreamText] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // The live conversation id. The prop is null on /ask until the first send
  // mints one — without tracking it here, Approve on a first-turn proposal
  // would have no conversation to address.
  const [activeId, setActiveId] = useState<string | null>(conversationId);
  const [busyId, setBusyId] = useState<string | null>(null);
  // `busyId` is a render behind a fast double press; a ref is not. The server
  // applies a proposal once whatever happens here.
  const resolving = useRef(false);
  const [dropState, setDropState] = useState<DropState>("none");
  const [, startTransition] = useTransition();
  const { streaming, send } = useAskStream();
  // Renders an approved write on a mounted board with no round-trip. A no-op
  // on /ask (no board cache) and for a board the user isn't viewing, so it
  // needs no guard here.
  const applyBoardEffects = useApplyBoardEffects();
  // After an applied batch: refetch each touched board that is mounted. The
  // catalog tools return text, not rows, so there is nothing to patch in.
  const resyncBoards = useResyncBoards();

  /**
   * ONE turn at a time, owned HERE rather than by the network layer.
   *
   * The composer used to be gated on `streaming`, which `useAskStream` only
   * raises once the fetch starts — so the whole createConversation /
   * appendUserMessage round-trip that PRECEDES the stream was an open window in
   * which a second submit could start a second, concurrent turn (gotcha-62).
   *
   * A ref, not state, because two submits can land in the same tick, before
   * React has re-rendered the composer with the new `disabled`. `turnBusy`
   * mirrors it for rendering; the ref is what actually decides.
   */
  const turnInFlight = useRef(false);
  const [turnBusy, setTurnBusy] = useState(false);

  // The composer's error surface: distinct from `status` above, which
  // narrates an IN-FLIGHT turn (the muted line under the thinking indicator).
  // This is the composer refusing to have sent anything — the
  // `createConversation`/`appendUserMessage` Server Action itself failing,
  // before any stream ever opened. `lastFailedSubmit` is a ref (not state)
  // because it is read only from the retry handler, never rendered directly.
  const [composerError, setComposerError] = useState<string | null>(null);
  const lastFailedSubmit = useRef<{ text: string } | null>(null);

  /**
   * The stream died mid-turn. Re-read the thread: the assistant turn has very
   * often already been persisted, in which case the user gets their real answer
   * (proposal card and all) instead of silence. One bounded, indexed, read-only
   * round-trip — cheap and idempotent enough to run without asking.
   *
   * "Did it land?" is one predicate: threads always end on the assistant's turn
   * once it exists, because the user's turn is persisted before the stream opens.
   */
  async function recoverAfterDrop(convId: string) {
    setStreamText(null);
    setStatus(null);
    setDropState("checking");
    const res = await recoverConversation({ conversationId: convId });
    if (res.ok && res.data.messages.at(-1)?.role === "assistant") {
      setMessages(res.data.messages);
      setDropState("recovered");
      // The turn may have auto-titled the thread. Same substitution as `done`:
      // a surface that owns its own list updates it itself.
      if (onTurnComplete) onTurnComplete();
      else router.refresh();
    } else {
      setDropState("unrecovered");
    }
  }

  async function onSubmit(text: string) {
    // The hard guard. Everything below — including two awaited Server Actions —
    // is part of ONE turn, and a second one may not start inside it.
    if (turnInFlight.current) return;
    turnInFlight.current = true;
    setTurnBusy(true);
    onTurnStart?.();
    try {
      let convId = activeId;
      setDropState("none");
      // A new send attempt — including a retry — clears the previous one's
      // alert immediately, whether or not this attempt also fails.
      setComposerError(null);
      const tmpId = `tmp-${Date.now()}`;
      setMessages((m) => [...m, { id: tmpId, role: "user", content: text }]);
      // Open the working state NOW, not when the first byte arrives: minting
      // the conversation / appending the user turn are round-trips of their
      // own, and silence during them is the same lie as silence during the
      // tool loop. `""` means "a turn is open with no tokens yet".
      setStreamText("");
      setStatus(null);

      if (!convId) {
        const res = await createConversation({
          firstMessage: text,
          ...(monoId
            ? { monoId }
            : boardId
              ? { boardId }
              : folderId
                ? { folderId }
                : {}),
        });
        if (!res.ok) {
          setStreamText(null);
          // Nothing was sent — roll back the optimistic bubble rather than
          // leaving an orphaned question with no answer in the transcript.
          setMessages((m) => m.filter((msg) => msg.id !== tmpId));
          lastFailedSubmit.current = { text };
          setComposerError(res.error);
          return;
        }
        convId = res.data.conversationId;
        setActiveId(convId);
        if (onStarted) onStarted(convId);
        // Client nav — no RSC refetch (working agreement #5).
        else window.history.pushState(null, "", `/ask/${convId}`);
      } else {
        const res = await appendUserMessage({
          conversationId: convId,
          content: text,
        });
        if (!res.ok) {
          setStreamText(null);
          setMessages((m) => m.filter((msg) => msg.id !== tmpId));
          lastFailedSubmit.current = { text };
          setComposerError(res.error);
          return;
        }
      }

      // Accumulate streamed tokens and any proposal in closure locals so the
      // `done` handler sees both regardless of React's render batching.
      let acc = "";
      let proposed: ValidatedAction[] = [];
      let stagedCalls: StagedCall[] = [];
      const outcome = await send(convId, (e) => {
        if (e.type === "token") {
          acc += e.text;
          setStreamText(acc);
        } else if (e.type === "status") {
          setStatus(e.text);
        } else if (e.type === "proposal") {
          proposed = e.actions;
        } else if (e.type === "staged") {
          stagedCalls = e.calls;
        } else if (e.type === "error") {
          setStatus(e.message);
          setStreamText(null);
        } else if (e.type === "done") {
          setMessages((m) => [
            ...m,
            {
              id: e.assistantMessageId || `a-${Date.now()}`,
              role: "assistant",
              content:
                acc ||
                (proposed.length || stagedCalls.length
                  ? PROPOSAL_FALLBACK_ANSWER
                  : ""),
              trace:
                proposed.length || stagedCalls.length
                  ? {
                      boardsConsulted: e.boardsConsulted,
                      ...(proposed.length ? { proposedActions: proposed } : {}),
                      ...(stagedCalls.length ? { stagedCalls } : {}),
                    }
                  : null,
            },
          ]);
          setStreamText(null);
          setStatus(null);
          if (onTurnComplete) onTurnComplete();
          else router.refresh(); // refresh rail (titles) once, after completion
        }
      });

      if (outcome === "dropped") await recoverAfterDrop(convId);
    } finally {
      // Released on every path — a stuck flag would strand the composer, which
      // is the failure mode this guard exists to avoid, not to create.
      turnInFlight.current = false;
      setTurnBusy(false);
      onTurnEnd?.();
    }
  }

  // One-shot first turn for a link-started chat. It sends only when the link
  // armed a sessionStorage token (consumed here, so Back/remount cannot send
  // again and a bare `?start=` URL never does). The ref keeps a StrictMode
  // double-mount from consuming twice.
  //
  // The URL is deliberately NOT rewritten here: the turn's own pushState to
  // /ask/<id> does that, exactly as for a typed first message. Stripping
  // `?start` first (replaceState "/ask") left the router's canonical URL
  // without the search its rendered page segment is keyed on, so the
  // createConversation action's revalidation re-rendered a different page
  // segment and swapped the streaming chat out for an empty one (live-run
  // defect B). The token, not the URL, is what stops a second send.
  const autoSent = useRef(false);
  useEffect(() => {
    if (!autoSend || conversationId || autoSent.current) return;
    autoSent.current = true;
    if (!consumeAskStart(autoSend)) return;
    void onSubmit(autoSend);
    // Mount-only by design: `onSubmit` closes over fresh state every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Resends the exact text `onSubmit` last failed on — the
   *  composer's Retry button. A no-op if nothing has failed (or a later send
   *  already cleared it), so it is safe to hand to `Composer` unconditionally. */
  function retryLastSend() {
    const last = lastFailedSubmit.current;
    if (!last) return;
    void onSubmit(last.text);
  }

  /** Approve or decline a proposal. Both append the server's outcome turn,
   *  which is what flips the card out of `idle` (see resolveProposalStates). */
  function resolve(messageId: string, approve: boolean) {
    if (!activeId || busyId || resolving.current) return;
    resolving.current = true;
    setBusyId(messageId);
    setStatus(null);
    startTransition(async () => {
      const action = approve ? applyAskProposal : cancelAskProposal;
      const res = await action({
        conversationId: activeId,
        messageId,
      }).finally(() => {
        resolving.current = false;
      });
      setBusyId(null);
      if (!res.ok) {
        setStatus(res.error);
        return;
      }
      applyBoardEffects(res.data.effects);
      setMessages((m) => [
        ...m,
        {
          id: res.data.messageId,
          role: "assistant",
          content: res.data.content,
          trace: res.data.trace,
        },
      ]);
    });
  }

  /** Apply the ticked rows of a staged batch, or dismiss it. Both append the
   *  server's outcome turn, which is what flips the card out of `idle`. */
  function resolveBatch(messageId: string, selectedIds: string[] | null) {
    if (!activeId || busyId || resolving.current) return;
    resolving.current = true;
    setBusyId(messageId);
    setStatus(null);
    startTransition(async () => {
      const res = await (
        selectedIds === null
          ? dismissBatch({ conversationId: activeId, messageId })
          : applyBatch({ conversationId: activeId, messageId, selectedIds })
      ).finally(() => {
        resolving.current = false;
      });
      setBusyId(null);
      if (!res.ok) {
        setStatus(res.error);
        return;
      }
      resyncBoards(res.data.touchedBoardIds);
      setMessages((m) => [
        ...m,
        {
          id: res.data.messageId,
          role: "assistant",
          content: res.data.content,
          trace: res.data.trace,
        },
      ]);
    });
  }

  return (
    <div className="flex h-full flex-col">
      {/* The board dock owns its own header (thread list + share toggle) and
          renders this component inside a panel on someone else's page — a
          title here would be a second, conflicting header. `boardId` is the
          reliable guard: the dock always sets it and the two /ask surfaces
          never do. The header appears once a real thread exists to name. */}
      {!boardId && activeId !== null ? (
        <ThreadHeader title={title ?? "Conversation"} speaker={speaker} />
      ) : null}
      <MessageList
        messages={messages}
        streamingText={streamText}
        status={status}
        busyMessageId={busyId}
        onApprove={(id) => resolve(id, true)}
        onCancel={(id) => resolve(id, false)}
        onApplyBatch={(id, ids) => resolveBatch(id, ids)}
        onDismissBatch={(id) => resolveBatch(id, null)}
        dropState={dropState}
        onRetryDrop={() => {
          if (activeId) void recoverAfterDrop(activeId);
        }}
        readOnly={readOnly}
        surface={surface}
        speaker={speaker}
      />
      {/* Never stranded: the composer is dead only while a turn or a recovery
          check is genuinely in flight — but for ALL of a turn, `turnBusy`
          covering the pre-stream round-trips that `streaming` misses. A viewer
          of someone else's shared thread gets no composer at all: /api/ask
          answers 403 for a turn on a thread the caller does not own, so a
          field that only produces a refusal is a lie about what they can do
          (the board dock says the same sentence, for the same reason). */}
      {readOnly ? (
        <p
          className={
            surface === "card"
              ? "text-muted-foreground border-t px-4 py-3 text-sm"
              : "text-muted-foreground px-3.5 py-3 text-sm"
          }
        >
          This thread was shared with the board. You can read it, but only its
          owner can reply.
        </p>
      ) : (
        <Composer
          disabled={turnBusy || streaming || dropState === "checking"}
          error={composerError}
          onRetry={retryLastSend}
          onSubmit={onSubmit}
          surface={surface}
          speakerName={speaker?.name}
        />
      )}
    </div>
  );
}
