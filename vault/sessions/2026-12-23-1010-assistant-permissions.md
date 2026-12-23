---
type: session
date: 2026-12-23
title: The assistant respects view-only access and applies a proposal once
branch: task/assistant-permissions
tags: [session, ai, permissions]
---

# The assistant respects view-only access and applies a proposal once

## What changed

- **View-only access.** `checkWriteAccess` (`src/lib/assistant/write-access.ts`) decides whether
  the acting account may make a change. It is asked when the assistant proposes and again when the
  proposal is applied. The ⌘K command uses `boardEditRefusal` (`src/lib/boards/edit-access.ts`) at
  the same two points. Both fail closed.
- **Applied once.** `claimProposal` (`src/lib/ai/proposal-claim.ts`) inserts into
  `ai_proposal_claims` right before the first write. The primary key refuses a second claim, and a
  claim is never released.
- **Own threads only.** `applyAskProposal` and `cancelAskProposal` now refuse a thread that belongs
  to someone else. A thread shared with a board is readable by everyone on that board.

## Worth knowing

- An update that RLS filters out matches zero rows without an error. `archive_item`,
  `renameBoardCore` and `deleteGoalCore` then report success. Those cores are unchanged; the
  assistant asks for access before it calls them.
- **Order matters:** `20261223055417_ai_proposal_claims.sql` must be live before this code ships.
  Without the table every Apply and Dismiss is refused. `anon-reachability.conformance.test.ts`
  fails until then, because it probes the live project for every table in the types file.
- `scripts/sql/dry-run-ai-proposal-claims.sql` checks the migration and keeps nothing.

## How to test

1. Sign in as someone with view access to a board, open it and ask the assistant to rename an item.
   It says in one sentence that the board is view only, and shows no card.
2. As an editor, ask for a new item and press Apply twice quickly. One item is created.
3. As an editor, open the same proposal in two tabs. Apply in the first, then in the second. The
   second tab says the changes were already handled.
4. As an editor, get a proposal, have the owner change you to view only, then press Apply. The row
   is marked as failed and nothing changes.
