import "server-only";
import * as z from "zod";
import { tool, type ToolSet } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type {
  ToolDescriptor,
  ToolInvokeContext,
} from "@/lib/mcp/tools/descriptor";
import { summariseProposal } from "./proposal-summary";
import { assistantDescriptors, effectOf } from "./catalog";
import { takesOrgId } from "./org-pin";
import { unsupportedReason } from "./unsupported";
import { MAX_STAGED_CALLS, stagedCallSchema, type StagedCall } from "./staged";
import { checkWriteAccess, type AccessCache } from "./write-access";

const OPAQUE_FAILURE = "Tool failed.";
export const ORG_MISMATCH_ERROR =
  "That organization is not the one you are working in.";
/** A Mono may not create boards (enforced by `boards_no_agent_creator` in the
 *  database too); refused here so the owner is never offered a card for it. */
export const MONO_NO_BOARDS_ERROR =
  "A Mono cannot create boards. Ask your owner to create the board, then add you to it.";
/** Apply runs as the Mono, so the Mono would own the goal or portfolio and its
 *  owner, unless an admin, could not edit what they had just confirmed. */
export const MONO_NO_PLANNING_ERROR =
  "A Mono cannot create goals or portfolios. Ask your owner to create it, or to ask the assistant outside this thread.";
export const STAGE_INVALID_ERROR =
  "This change could not be lined up. Nothing was staged.";

/** The one failure shape the model sees. The preamble names this field. */
function failure(message: string): { error: string } {
  return { error: message };
}

/**
 * Pin an org-scoped call to the active org. The catalog was written for a
 * user-level MCP connection, where an omitted `orgId` means "the user's first
 * org by name". Here it must mean the org the user is working in, so it is
 * filled in before the call is classified, run or staged; a different org is
 * refused. Returns null for a refusal.
 *
 * Known residual: calls addressed by board, item, group, column, view or
 * automation id are not org-checked here beyond RLS (tracked for Plan B).
 */
function pinToOrg(
  d: ToolDescriptor,
  input: Record<string, unknown>,
  orgId: string,
): Record<string, unknown> | null {
  if (!takesOrgId(d)) return input;
  if (input.orgId === undefined || input.orgId === null)
    return { ...input, orgId };
  return input.orgId === orgId ? input : null;
}

/**
 * The assistant's tool set. A read runs now, under the user's own client, so
 * RLS decides what it can see. A write is never run here: it is checked against
 * what the acting account may change, described, handed to `stage`, and
 * reported to the model as waiting for confirmation.
 */
export function buildAssistantTools(args: {
  ctx: ToolInvokeContext;
  /** The acting account's client. Used to find which board a staged call
   *  addresses and whether that account may change it. */
  client: SupabaseClient<Database>;
  /** The active org. Every org-scoped call is pinned to it. */
  orgId: string;
  /** Records one staged call. Returns false when the batch is full. */
  stage: (call: StagedCall) => boolean;
  /** Test seam. Defaults to the real catalog. */
  descriptors?: readonly ToolDescriptor[];
  /**
   * A card label for a staged call, built on the server from real board data
   * (see `describe.ts`), or null to use the generic summary. Never model text.
   */
  describe?: (tool: string, input: Record<string, unknown>) => string | null;
  /** True on a Mono thread: calls a Mono may never make are refused. */
  actingAsMono?: boolean;
}): ToolSet {
  const descriptors = args.descriptors ?? assistantDescriptors();
  const accessCache: AccessCache = new Map();
  return Object.fromEntries(
    descriptors.map((d) => [
      d.name,
      tool({
        description: d.description,
        inputSchema: z.object(d.inputSchema),
        execute: async (raw: Record<string, unknown>) => {
          const input = pinToOrg(d, raw, args.orgId);
          if (input === null) return failure(ORG_MISMATCH_ERROR);
          if (
            args.actingAsMono &&
            d.name === "manage_board" &&
            input.action === "create"
          )
            return failure(MONO_NO_BOARDS_ERROR);
          if (
            args.actingAsMono &&
            (d.name === "manage_goal" || d.name === "manage_portfolio") &&
            input.action === "create"
          )
            return failure(MONO_NO_PLANNING_ERROR);
          const reason = unsupportedReason(d.name, input);
          if (reason) return failure(reason);
          const effect = effectOf(d, input);
          if (effect === "read") {
            try {
              const r = await d.invoke(args.ctx, input);
              const text = r.content.map((c) => c.text).join("\n");
              return r.isError ? failure(text || OPAQUE_FAILURE) : text;
            } catch (e) {
              return failure(e instanceof Error ? e.message : OPAQUE_FAILURE);
            }
          }
          // Nobody is offered a change they cannot make. Apply asks again.
          const { refusal, boardId } = await checkWriteAccess({
            client: args.client,
            actorId: args.ctx.actorId,
            orgId: args.orgId,
            descriptor: d,
            input,
            cache: accessCache,
          });
          if (refusal) return failure(refusal);
          // The label describes the SAME pinned input that is stored below and
          // later applied. A describer that fails costs only the nicer label.
          let summary: string | null = null;
          try {
            summary = args.describe?.(d.name, input) ?? null;
          } catch {
            summary = null;
          }
          // The provider's tool call id is not used: an empty, over-long or
          // repeated one would make the stored trace fail to parse on reload,
          // or make two rows tick together. Validated here so what is stored
          // is exactly what `parseToolTrace` will accept back.
          const parsed = stagedCallSchema.safeParse({
            id: crypto.randomUUID(),
            tool: d.name,
            input,
            summary: summary ?? summariseProposal(d.name, input),
            destructive: effect === "destructive",
            boardId,
          } satisfies StagedCall);
          if (!parsed.success) return failure(STAGE_INVALID_ERROR);
          const call = parsed.data;
          if (!args.stage(call))
            return failure(
              `This turn already has ${MAX_STAGED_CALLS} staged changes, the most one confirmation can hold. Stop staging and tell the user.`,
            );
          return {
            staged: true,
            summary: call.summary,
            note: "Not applied. Waiting for the user to confirm.",
          };
        },
      }),
    ]),
  );
}
