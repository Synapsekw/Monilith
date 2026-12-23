"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Kicker } from "@/components/ui/kicker";
import {
  proposeActions,
  executeActions,
  type QuickProposal,
} from "@/lib/ai/write/actions";
import { useApplyBoardEffects } from "@/lib/boards/use-ai-effects";
import { ActionConfirmCard, type ConfirmState } from "./ActionConfirmCard";
import type { AiConversationTurn } from "@/lib/ai/write/schema";

const MIN = 3;

type DisplayTurn = { role: "you" | "ai"; text: string };

/** Three pulsing dots — a live "the model is thinking" signal. */
function WorkingDots() {
  return (
    <span className="flex gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="bg-muted-foreground/60 size-1.5 animate-pulse rounded-full"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}

/**
 * ⌘K quick-action composer — a multi-turn clarification loop. The user's
 * command and the model's questions stack into a mini transcript; the same box
 * at the bottom is the reply box. Each turn threads the opaque Anthropic
 * transcript back so the model continues rather than restarts, until it can
 * propose a concrete action (confirm card) or the user cancels. All client
 * state — no RSC navigation.
 */
export function QuickAction({ onClose }: { onClose: () => void }) {
  const [instruction, setInstruction] = useState("");
  const [turns, setTurns] = useState<DisplayTurn[]>([]);
  const [history, setHistory] = useState<AiConversationTurn[]>([]);
  const [proposals, setProposals] = useState<QuickProposal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [pending, start] = useTransition();
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Refocus the reply box whenever the model asks a follow-up.
  useEffect(() => {
    if (!thinking && !proposals.length && turns.at(-1)?.role === "ai")
      boxRef.current?.focus();
  }, [thinking, proposals.length, turns]);

  // Keep the latest turn (and the "working" row) in view as the thread grows.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, thinking]);

  function run() {
    const text = instruction.trim();
    if (text.length < MIN || pending) return;
    setTurns((prev) => [...prev, { role: "you", text }]);
    setInstruction("");
    setError(null);
    setThinking(true);
    start(async () => {
      const res = await proposeActions({ instruction: text, history });
      setThinking(false);
      if (!res.ok) return setError(res.error);
      setHistory(res.data.history ?? []);
      if (res.data.proposals.length > 0)
        return setProposals(res.data.proposals);
      setTurns((prev) => [
        ...prev,
        {
          role: "ai",
          text: res.data.clarification ?? "I couldn't work that out.",
        },
      ]);
    });
  }

  return (
    <div className="flex max-h-[80dvh] min-h-0 flex-col gap-3 overflow-y-auto p-3 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between">
        <Kicker>Run a command</Kicker>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>

      {turns.length > 0 ? (
        <div
          ref={scrollRef}
          className="divide-border bg-surface-sunken flex max-h-[40dvh] shrink-0 flex-col divide-y overflow-y-auto rounded-lg border"
        >
          {turns.map((t, i) => (
            <div key={i} className="flex flex-col gap-1 p-2.5">
              <Kicker>{t.role === "you" ? "You" : "AI"}</Kicker>
              <p className="text-foreground text-sm whitespace-pre-wrap">
                {t.text}
              </p>
            </div>
          ))}
          {thinking ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 p-2.5"
            >
              <WorkingDots />
              <span className="text-muted-foreground text-sm">
                AI is working…
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {proposals.map(({ proposalId, action }) => (
        <ProposedAction
          key={proposalId}
          proposalId={proposalId}
          action={action}
          onCancel={proposals.length === 1 ? onClose : undefined}
        />
      ))}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      {proposals.length === 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
          className="flex flex-col gap-2"
        >
          <Textarea
            ref={boxRef}
            autoFocus
            rows={2}
            value={instruction}
            disabled={thinking}
            aria-label="Command"
            placeholder={
              turns.length
                ? "Reply…"
                : "e.g. create task Ship v2 due Friday for Dana in Backlog"
            }
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                run();
              }
            }}
          />
          <div className="flex items-center justify-end gap-2">
            <span className="text-kicker text-xs">⌘↵ to run</span>
            <Button
              type="submit"
              size="sm"
              disabled={instruction.trim().length < MIN || thinking}
            >
              <Wand2 className="size-3.5" />
              {thinking ? "Working…" : "Run"}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

// The proposal list is immutable for the life of the command. Each card
// owns its result, including partial writes and dismissal.
function ProposedAction({
  proposalId,
  action,
  onCancel,
}: QuickProposal & { onCancel?: () => void }) {
  // Catch a second press synchronously, before the disabled button renders.
  const approving = useRef(false);
  const [state, setState] = useState<ConfirmState>("idle");
  const [note, setNote] = useState<string | null>(null);
  const [, start] = useTransition();
  // Renders an approved write on a mounted board with no round-trip. ⌘K opens
  // over any page, so this is a silent no-op wherever no board cache exists.
  const applyBoardEffects = useApplyBoardEffects();

  function approve() {
    if (state !== "idle" || approving.current || !proposalId) return;
    approving.current = true;
    setState("running");
    start(async () => {
      const res = await executeActions({ proposalId, actions: [action] });
      if (!res.ok) {
        setState("error");
        setNote(res.error);
        return;
      }
      const failed = res.data.results.find((r) => !r.ok);
      // BEFORE the failure branch on purpose: a create whose field write failed
      // still created the row, so the board must show what actually landed.
      applyBoardEffects(res.data.effects);
      if (failed && !failed.ok) {
        setState("error");
        setNote(failed.error);
        return;
      }
      const created = res.data.results.find((r) => r.ok && r.itemId);
      setState("done");
      setNote(
        created && created.ok && created.itemId
          ? "Created — open it from the board."
          : "Done.",
      );
    });
  }

  return (
    <ActionConfirmCard
      action={action}
      state={state}
      resultNote={note ?? undefined}
      onApprove={approve}
      onCancel={
        onCancel ??
        (() => {
          setState("done");
          setNote("Canceled.");
        })
      }
    />
  );
}
