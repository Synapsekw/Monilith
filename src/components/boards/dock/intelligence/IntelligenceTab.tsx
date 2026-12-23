"use client";

import { useContext, useEffect, useRef } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Kicker } from "@/components/ui/kicker";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ruleDraftFor,
  type RuleBoardMeta,
} from "@/lib/ai/board-intelligence/rule-draft";
import type { BoardCache } from "@/lib/boards/cache";
import { boardKey } from "@/lib/boards/use-board-cache";
import { resolveWorkRule } from "@/lib/boards/work-guess";
import { useBoardIntelligenceStore } from "@/stores/board-intelligence";
import { AskComposer } from "./AskComposer";
import { BriefBlock } from "./BriefBlock";
import { SuggestionCard } from "./SuggestionCard";
import { useIntelligenceRun } from "./use-intelligence-run";
import type { QaPair } from "./use-intelligence-ask";

/**
 * The shape of the answer, not a spinner: three brief lines and two cards.
 * `variant="chrome"` because the dock is painted on the wash, like the rest of
 * the dock's skeletons — an opaque `bg-muted` block is a grey patch there.
 */
function Reading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Reading the board"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <Skeleton variant="chrome" className="h-3 w-full" />
        <Skeleton variant="chrome" className="h-3 w-11/12" />
        <Skeleton variant="chrome" className="h-3 w-2/3" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton variant="chrome" className="h-20 w-full rounded-lg" />
        <Skeleton variant="chrome" className="h-20 w-full rounded-lg" />
      </div>
    </div>
  );
}

/**
 * The dock's second section: what happened on this board, and what to do next.
 *
 * Fetching budget (working agreement #5): opening this tab issues NO read. The
 * page hands the latest run to the store (Task 8) and the tab renders it.
 * `runOnMount` is the one exception — either the tab opened with nothing
 * cached, or the user pressed "Catch me up" on the strip — and it is guarded so
 * that a re-render can never repeat a request that was already answered.
 */
export function IntelligenceTab({
  boardId,
  canApply,
  runOnMount,
  onRanOnMount,
  ruleMeta,
  onOpenInChat,
}: {
  boardId: string;
  canApply: boolean;
  runOnMount: boolean;
  onRanOnMount: () => void;
  /** Column kinds and member ids, for `ruleDraftFor` — the least the mapper
   *  needs to decide whether a card's suggestion becomes a standing rule.
   *  The page already reads both; this adds no new query (spec §2.2/§4). */
  ruleMeta: RuleBoardMeta;
  /** Wired by a later task (spec §3.3) — the tab only forwards it. */
  onOpenInChat?: (pair: QaPair) => void | Promise<void>;
}) {
  const requestRule = useBoardIntelligenceStore((s) => s.requestRule);
  const queryClient = useContext(QueryClientContext);
  /** `ruleMeta` with the owner and due columns as they are now: Work tracking
   *  saves into the board cache, not into the page's props. */
  const currentMeta = (): RuleBoardMeta => {
    const cache = queryClient?.getQueryData<BoardCache>(boardKey(boardId));
    if (!cache) return ruleMeta;
    const rule = resolveWorkRule(cache.columns, cache.board);
    return {
      ...ruleMeta,
      columns: cache.columns,
      dueColumnId: rule.dueColumn?.id ?? null,
      ownerColumnId: rule.ownerColumn?.id ?? null,
    };
  };
  const {
    run,
    running,
    error,
    staleByAge,
    nowMs,
    pending,
    visible,
    catchMeUp,
    refresh,
    dismiss,
    apply,
  } = useIntelligenceRun(boardId, { canApply });

  /**
   * One read per ASKING, however many times React re-renders the asking.
   *
   * Edge-triggered rather than mount-once: the parent lowers `runOnMount` as
   * soon as the read is KICKED OFF, so releasing the guard there is what lets a
   * SECOND "Catch me up" read the board again — a mount-once ref would answer
   * the first request and silently swallow every one after it.
   *
   * `onRanOnMount` fires BEFORE the await, not in `.finally`: this panel
   * unmounts whenever the reader switches to Chat or closes the dock, taking
   * `kicked` with it, so a request still in flight would be re-kicked on the
   * next mount — a second metered model call for one ask. Lowering the parent's
   * flag at kick time is the only half of the guard that survives the unmount.
   */
  const kicked = useRef(false);
  useEffect(() => {
    if (!runOnMount) {
      kicked.current = false;
      return;
    }
    if (kicked.current) return;
    kicked.current = true;
    onRanOnMount();
    void catchMeUp();
  }, [runOnMount, catchMeUp, onRanOnMount]);

  return (
    <div
      id="dock-panel-intelligence"
      role="tabpanel"
      aria-labelledby="dock-tab-intelligence"
      // A page-region scroller, so it reserves the scrollbar gutter — without
      // it the whole panel shifts sideways the moment a third suggestion
      // arrives (src/app/scroll-containers.test.ts).
      data-scroll-container
      className="prism-dock chrome-reset bg-content-surface flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3"
    >
      {error && (
        <div className="flex items-center gap-2">
          <p className="text-destructive min-w-0 flex-1 text-xs">{error}</p>
          {/* A retry belongs here only when the READ is what failed. With a
              brief on screen the failure came from a card's own button, and
              re-running the whole model is not what "Try again" would mean. */}
          {!run && (
            <Button variant="ghost" size="xs" onClick={() => void catchMeUp()}>
              Try again
            </Button>
          )}
        </div>
      )}

      {/* The skeleton stands in for a brief that does not exist yet. Once one
          does, a REFRESH leaves it on screen — replacing a readable answer with
          five grey bars costs the reader the thing they came for, and the
          disabled Refresh already says a new one is on its way. */}
      {run ? null : running ? (
        <Reading />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-muted-foreground text-sm">
            Nothing yet — a brief of the last 7 days and what to do next.
          </p>
          <Button size="sm" onClick={() => void catchMeUp()}>
            Catch me up
          </Button>
        </div>
      )}

      {run && (
        <>
          <BriefBlock
            brief={run.payload.brief}
            generatedAt={run.generatedAt}
            nowMs={nowMs}
            stale={staleByAge}
            onRefresh={() => void refresh()}
            running={running}
          />

          {visible.length > 0 ? (
            <div className="flex flex-col gap-2">
              <Kicker size="xs">{`Suggested · ${visible.length}`}</Kicker>
              <ul className="flex flex-col gap-2">
                {visible.map((s) => {
                  // The draft is also the ANSWER to "should this card offer
                  // the button" — asking the mapper is the whole check
                  // (spec §2.2).
                  const draftNow = () =>
                    s.actions[0]
                      ? ruleDraftFor(s.actions[0], currentMeta())
                      : null;
                  return (
                    <SuggestionCard
                      key={s.id}
                      suggestion={s}
                      canApply={canApply}
                      pending={pending}
                      onApply={(i) => void apply(s.id, i)}
                      onDismiss={() => void dismiss(s.id)}
                      onAlwaysDoThis={
                        draftNow()
                          ? () => {
                              const draft = draftNow();
                              if (draft) requestRule(boardId, draft);
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </ul>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              Nothing needs attention right now.
            </p>
          )}
        </>
      )}

      {/* The footer group, OUTSIDE `run &&` on purpose (spec §3.2): the
          composer is "disabled when no run is cached, with a one-liner
          pointing at 'Catch me up'", which it can only ever be if it mounts
          before one exists. Pinned to the bottom of the panel with the
          hairline above it, so with no brief it reads as the composer waiting
          its turn rather than a second paragraph arguing with the empty
          state's own "Catch me up" — one invites the brief, the other says
          why asking is unavailable, and both name the same action. */}
      <div className="mt-auto flex flex-col gap-4">
        <AskComposer
          runId={run?.id ?? null}
          boardId={boardId}
          onOpenInChat={onOpenInChat}
        />

        {run && (
          <p className="text-muted-foreground text-3xs font-mono">
            {`${canApply ? "Read-only until you apply" : "Read-only"} · ${
              run.model ?? "model"
            } · ${run.tokensIn + run.tokensOut} tokens`}
          </p>
        )}
      </div>
    </div>
  );
}
